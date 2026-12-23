import { createHmac, randomInt, randomUUID, timingSafeEqual } from 'node:crypto';
import { env } from '../../config/env';
import { supabaseAdmin as db } from '../../config/supabase';
import { AppError } from '../../lib/errors';
import { sendOtpEmail } from '../../lib/mailer';
import { logger } from '../../lib/logger';

export type OtpPurpose = 'login' | 'reset';

export const OTP_TTL_SECONDS = 10 * 60;
const MAX_ATTEMPTS = 5;
const RESEND_COOLDOWN_SECONDS = 60;
const MAX_SENDS_PER_HOUR = 5;

const hashCode = (id: string, code: string) =>
  createHmac('sha256', env.OTP_SECRET).update(`${id}:${code}`).digest('hex');

export const invalidOtp = () => new AppError(400, 'INVALID_OTP', 'Incorrect or expired code.');

export async function issueOtp(userId: string, email: string, purpose: OtpPurpose) {
  const now = Date.now();

  const { data: recent, error } = await db
    .from('auth_otps')
    .select('created_at')
    .eq('user_id', userId)
    .eq('purpose', purpose)
    .gte('created_at', new Date(now - 60 * 60 * 1000).toISOString())
    .order('created_at', { ascending: false });
  if (error) throw error;

  if (recent.length >= MAX_SENDS_PER_HOUR) {
    throw new AppError(429, 'OTP_LIMIT', 'Too many codes requested. Please try again later.');
  }
  if (recent[0]) {
    const waitSeconds = Math.ceil(
      (RESEND_COOLDOWN_SECONDS * 1000 - (now - new Date(recent[0].created_at).getTime())) / 1000
    );
    if (waitSeconds > 0) {
      throw new AppError(429, 'OTP_COOLDOWN', `Please wait ${waitSeconds} seconds before requesting another code.`, {
        retryAfterSeconds: waitSeconds,
      });
    }
  }

  // Only the newest code is valid
  await db
    .from('auth_otps')
    .update({ consumed_at: new Date().toISOString() })
    .eq('user_id', userId)
    .eq('purpose', purpose)
    .is('consumed_at', null);

  const id = randomUUID();
  const code = randomInt(0, 1_000_000).toString().padStart(6, '0');

  const { error: insertError } = await db.from('auth_otps').insert({
    id,
    user_id: userId,
    purpose,
    code_hash: hashCode(id, code),
    expires_at: new Date(now + OTP_TTL_SECONDS * 1000).toISOString(),
  });
  if (insertError) throw insertError;

   try {
    await sendOtpEmail(email, code, purpose, OTP_TTL_SECONDS / 60);
  } catch (err) {
    logger.error({ err }, 'Failed to send OTP email');
    await db.from('auth_otps').delete().eq('id', id);
    throw new AppError(502, 'EMAIL_FAILED', 'We could not send the email. Please try again.');
  }
}

export async function verifyOtp(userId: string, purpose: OtpPurpose, code: string) {
  const { data: row, error } = await db
    .from('auth_otps')
    .select('id, code_hash, expires_at')
    .eq('user_id', userId)
    .eq('purpose', purpose)
    .is('consumed_at', null)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  if (!row) throw invalidOtp();

  if (new Date(row.expires_at).getTime() < Date.now()) {
    throw new AppError(400, 'OTP_EXPIRED', 'This code has expired. Request a new one.');
  }

  // Count the attempt first (atomically), so parallel guesses can't exceed the limit
  const { data: attempts, error: bumpError } = await db.rpc('bump_otp_attempts', { p_id: row.id });
  if (bumpError) throw bumpError;
  if ((attempts as number) > MAX_ATTEMPTS) {
    throw new AppError(429, 'OTP_LOCKED', 'Too many wrong attempts. Request a new code.');
  }

  const matches = timingSafeEqual(Buffer.from(row.code_hash, 'hex'), Buffer.from(hashCode(row.id, code), 'hex'));
  if (!matches) {
    throw new AppError(400, 'INVALID_OTP', 'Incorrect code.', {
      attemptsLeft: Math.max(MAX_ATTEMPTS - (attempts as number), 0),
    });
  }

  // Single use
  const { data: consumed, error: consumeError } = await db
    .from('auth_otps')
    .update({ consumed_at: new Date().toISOString() })
    .eq('id', row.id)
    .is('consumed_at', null)
    .select('id');
  if (consumeError) throw consumeError;
  if (!consumed?.length) throw invalidOtp();
}