import { newAnonClient, supabaseAdmin as db } from '../../config/supabase';
import { AppError } from '../../lib/errors';
import { getDummyHash, hashPassword, verifyPassword } from '../../lib/password';
import { invalidOtp, issueOtp, verifyOtp } from './otp.service';

const MAX_PASSWORD_FAILURES = 5;
const LOCK_MINUTES = 15;

export interface AuthResult {
  session: { accessToken: string; refreshToken: string; expiresAt: number };
  user: { id: string; email: string };
}

async function findUserByEmail(email: string): Promise<{ id: string; email: string } | null> {
  const { data, error } = await db.from('profiles').select('id, email').eq('email', email).maybeSingle();
  if (error) throw error;
  return data;
}

async function isEmailVerified(userId: string): Promise<boolean> {
  const { data, error } = await db.auth.admin.getUserById(userId);
  if (error) throw error;
  return !!data.user?.email_confirmed_at;
}

/**
 * Creates a Supabase session for a user whose identity we have already verified
 * (password + OTP, or biometric signature). Supabase never holds a password for
 * these users, so this is the only way a session can be created.
 */
export async function createSessionForUser(user: { id: string; email: string }): Promise<AuthResult> {
  const { data: link, error } = await db.auth.admin.generateLink({ type: 'magiclink', email: user.email });
  const tokenHash = link?.properties?.hashed_token;
  if (error || !tokenHash) throw new AppError(500, 'SESSION_FAILED', 'Could not start your session');

  const { data, error: verifyError } = await newAnonClient().auth.verifyOtp({
    token_hash: tokenHash,
    type: 'magiclink',
  });
  if (verifyError || !data.session) throw new AppError(500, 'SESSION_FAILED', 'Could not start your session');

  return {
    session: {
      accessToken: data.session.access_token,
      refreshToken: data.session.refresh_token,
      expiresAt: data.session.expires_at ?? 0,
    },
    user,
  };
}

/* ---------------------------- signup ---------------------------- */

export async function signup(email: string, password: string) {
  let userId: string;

  const existing = await findUserByEmail(email);
  if (existing) {
    if (await isEmailVerified(existing.id)) {
      throw new AppError(409, 'EMAIL_EXISTS', 'An account with this email already exists. Try logging in.');
    }
    userId = existing.id; // abandoned signup: the newest attempt replaces the old password
  } else {
    // No password is stored in Supabase Auth: passwords are checked by us (see credentials table)
    const { data, error } = await db.auth.admin.createUser({ email, email_confirm: false });
    if (error) {
      if (error.code === 'email_exists') {
        throw new AppError(409, 'EMAIL_EXISTS', 'An account with this email already exists. Try logging in.');
      }
      throw error;
    }
    userId = data.user.id;
  }

  const { error } = await db.from('credentials').upsert({
    user_id: userId,
    password_hash: await hashPassword(password),
    failed_attempts: 0,
    locked_until: null,
    updated_at: new Date().toISOString(),
  });
  if (error) throw error;

  await issueOtp(userId, email, 'signup');
}

export async function verifySignup(email: string, code: string): Promise<AuthResult> {
  const user = await findUserByEmail(email);
  if (!user) throw invalidOtp();

  await verifyOtp(user.id, 'signup', code);

  const { error } = await db.auth.admin.updateUserById(user.id, { email_confirm: true });
  if (error) throw error;

  return createSessionForUser(user);
}

/* ----------------------------- login ---------------------------- */

export async function login(email: string, password: string) {
  const user = await findUserByEmail(email);

  const { data: cred, error } = user
    ? await db.from('credentials').select('*').eq('user_id', user.id).maybeSingle()
    : { data: null, error: null };
  if (error) throw error;

  if (cred?.locked_until && new Date(cred.locked_until).getTime() > Date.now()) {
    throw new AppError(429, 'ACCOUNT_LOCKED', 'Too many failed attempts. Try again in a few minutes.');
  }

  // Always run a hash comparison so timing doesn't reveal whether the email exists
  const valid = await verifyPassword(password, cred?.password_hash ?? (await getDummyHash()));

  if (!user || !cred || !valid) {
    if (user && cred) {
      const failures = cred.failed_attempts + 1;
      const lock = failures >= MAX_PASSWORD_FAILURES;
      await db
        .from('credentials')
        .update({
          failed_attempts: lock ? 0 : failures,
          locked_until: lock ? new Date(Date.now() + LOCK_MINUTES * 60 * 1000).toISOString() : null,
        })
        .eq('user_id', user.id);
    }
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password.');
  }

  if (cred.failed_attempts > 0) {
    await db.from('credentials').update({ failed_attempts: 0, locked_until: null }).eq('user_id', user.id);
  }

  if (!(await isEmailVerified(user.id))) {
    await issueOtp(user.id, user.email, 'signup');
    throw new AppError(403, 'EMAIL_NOT_VERIFIED', 'Please verify your email first. We sent you a new code.');
  }

  await issueOtp(user.id, user.email, 'login');
}

export async function verifyLogin(email: string, code: string): Promise<AuthResult> {
  const user = await findUserByEmail(email);
  if (!user) throw invalidOtp();

  await verifyOtp(user.id, 'login', code);
  return createSessionForUser(user);
}

/* ---------------------------- session --------------------------- */

export async function refresh(refreshToken: string) {
  const { data, error } = await newAnonClient().auth.refreshSession({ refresh_token: refreshToken });
  if (error || !data.session) throw new AppError(401, 'SESSION_EXPIRED', 'Your session has expired. Please log in again.');
  return {
    accessToken: data.session.access_token,
    refreshToken: data.session.refresh_token,
    expiresAt: data.session.expires_at ?? 0,
  };
}

export async function logout(accessToken: string) {
  // Ends only this device's session
  await db.auth.admin.signOut(accessToken, 'local');
}

export async function getProfile(userId: string) {
  const { data, error } = await db.from('profiles').select('id, email, created_at').eq('id', userId).single();
  if (error) throw error;
  return { id: data.id, email: data.email, createdAt: data.created_at };
}