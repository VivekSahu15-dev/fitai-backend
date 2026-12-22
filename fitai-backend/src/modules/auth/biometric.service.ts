import { randomBytes } from 'node:crypto';
import { supabaseAdmin as db } from '../../config/supabase';
import { AppError } from '../../lib/errors';
import { isValidPublicKey, verifyDeviceSignature } from '../../lib/deviceSignature';
import { AuthResult, createSessionForUser } from './auth.service';

const CHALLENGE_TTL_SECONDS = 120;

const failed = () => new AppError(401, 'BIOMETRIC_FAILED', 'Biometric login failed. Please log in with your password.');

export async function enrollDevice(userId: string, input: { deviceId: string; deviceName?: string; publicKey: string }) {
  if (!isValidPublicKey(input.publicKey)) {
    throw new AppError(400, 'INVALID_PUBLIC_KEY', 'The device public key is not valid.');
  }

  // device_id is unique: enrolling again replaces the key (and moves the device to this account)
  const { error } = await db.from('biometric_devices').upsert(
    {
      device_id: input.deviceId,
      user_id: userId,
      device_name: input.deviceName ?? null,
      public_key: input.publicKey,
      revoked_at: null,
      last_used_at: null,
    },
    { onConflict: 'device_id' }
  );
  if (error) throw error;
}

export async function createChallenge(deviceId: string) {
  const { data: device, error } = await db
    .from('biometric_devices')
    .select('id, revoked_at')
    .eq('device_id', deviceId)
    .maybeSingle();
  if (error) throw error;
  if (!device || device.revoked_at) {
    throw new AppError(404, 'DEVICE_NOT_ENROLLED', 'Biometric login is not set up on this device.');
  }

  // Housekeeping: drop expired challenges
  await db.from('biometric_challenges').delete().lt('expires_at', new Date().toISOString());

  const nonce = randomBytes(32).toString('base64url');
  const { data, error: insertError } = await db
    .from('biometric_challenges')
    .insert({
      device_row_id: device.id,
      nonce,
      expires_at: new Date(Date.now() + CHALLENGE_TTL_SECONDS * 1000).toISOString(),
    })
    .select('id')
    .single();
  if (insertError) throw insertError;

  return { challengeId: data.id as string, nonce, expiresInSeconds: CHALLENGE_TTL_SECONDS };
}

export async function biometricLogin(input: { deviceId: string; challengeId: string; signature: string }): Promise<AuthResult> {
  const { data: device, error } = await db
    .from('biometric_devices')
    .select('id, user_id, public_key, revoked_at')
    .eq('device_id', input.deviceId)
    .maybeSingle();
  if (error) throw error;
  if (!device || device.revoked_at) throw failed();

  // A challenge works once, even if the signature turns out to be wrong
  const { data: consumed, error: consumeError } = await db
    .from('biometric_challenges')
    .update({ used_at: new Date().toISOString() })
    .eq('id', input.challengeId)
    .eq('device_row_id', device.id)
    .is('used_at', null)
    .gt('expires_at', new Date().toISOString())
    .select('nonce');
  if (consumeError) throw consumeError;
  if (!consumed?.length) throw failed();

  if (!verifyDeviceSignature(device.public_key, consumed[0].nonce, input.signature)) throw failed();

  const { data: profile, error: profileError } = await db
    .from('profiles')
    .select('id, email')
    .eq('id', device.user_id)
    .single();
  if (profileError) throw profileError;

  await db.from('biometric_devices').update({ last_used_at: new Date().toISOString() }).eq('id', device.id);
  return createSessionForUser(profile);
}

export async function revokeDevice(userId: string, deviceId: string) {
  const { error } = await db
    .from('biometric_devices')
    .update({ revoked_at: new Date().toISOString() })
    .eq('device_id', deviceId)
    .eq('user_id', userId);
  if (error) throw error;
}