import { newAnonClient, supabaseAdmin as db } from '../../config/supabase';
import { AppError } from '../../lib/errors';
import { getDummyHash, hashPassword, verifyPassword } from '../../lib/password';
import { invalidOtp, issueOtp, verifyOtp } from './otp.service';

const MAX_PASSWORD_FAILURES = 5;
const LOCK_MINUTES = 15;

export interface AuthResult {
  session: { accessToken: string; refreshToken: string; expiresAt: number };
  user: { id: string; email: string };
  onboardingCompleted: boolean;
}

interface UserRow {
  id: string;
  email: string;
  email_verified_at: string | null;
}

async function findUserByEmail(email: string): Promise<UserRow | null> {
  const { data, error } = await db
    .from('profiles')
    .select('id, email, email_verified_at')
    .eq('email', email)
    .maybeSingle();
  if (error) throw error;
  return data;
}

async function hasUserDetails(userId: string): Promise<boolean> {
  const { data, error } = await db.from('user_details').select('user_id').eq('user_id', userId).maybeSingle();
  if (error) throw error;
  return !!data;
}

async function markEmailVerified(userId: string) {
  const { error } = await db
    .from('profiles')
    .update({ email_verified_at: new Date().toISOString() })
    .eq('id', userId);
  if (error) throw error;
}

/**
 * Creates the account: a Supabase auth user (no password stored there) plus our own
 * password hash. Passwords are checked by us, so OTP can't be skipped through Supabase.
 */
async function createAccount(email: string, password: string): Promise<{ id: string }> {
  const { data, error } = await db.auth.admin.createUser({ email, email_confirm: true });
  if (error) {
    if (error.code === 'email_exists') {
      throw new AppError(409, 'EMAIL_EXISTS', 'An account with this email already exists. Try logging in.');
    }
    throw error;
  }

  const { error: credError } = await db
    .from('credentials')
    .insert({ user_id: data.user.id, password_hash: await hashPassword(password) });
  if (credError) {
    await db.auth.admin.deleteUser(data.user.id); // don't leave a half-created account behind
    throw credError;
  }
  return { id: data.user.id };
}

/**
 * Creates a Supabase session for a user whose identity we have already verified
 * (signup, password + OTP, or biometric signature).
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
    user: { id: user.id, email: user.email },
    onboardingCompleted: await hasUserDetails(user.id),
  };
}

/* ---------------------------- signup ---------------------------- */

// No OTP here. The email is verified by the first successful OTP login.
export async function signup(email: string, password: string): Promise<AuthResult> {
  if (await findUserByEmail(email)) {
    throw new AppError(409, 'EMAIL_EXISTS', 'An account with this email already exists. Try logging in.');
  }
  const account = await createAccount(email, password);
  return createSessionForUser({ id: account.id, email });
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

  await issueOtp(user.id, user.email, 'login');
}

export async function verifyLogin(email: string, code: string): Promise<AuthResult> {
  const user = await findUserByEmail(email);
  if (!user) throw invalidOtp();

  await verifyOtp(user.id, 'login', code);
  if (!user.email_verified_at) await markEmailVerified(user.id); // first OTP login proves the email is theirs

  return createSessionForUser(user);
}

/* ------------------------- password reset ------------------------ */

export async function forgotPassword(email: string) {
  const user = await findUserByEmail(email);
  if (!user) return; // same response either way, so emails can't be discovered

  try {
    await issueOtp(user.id, user.email, 'reset');
  } catch (err) {
    if (err instanceof AppError && ['OTP_COOLDOWN', 'OTP_LIMIT', 'EMAIL_FAILED'].includes(err.code)) return;
    throw err;
  }
}

export async function resetPassword(email: string, code: string, newPassword: string) {
  const user = await findUserByEmail(email);
  if (!user) throw invalidOtp();

  await verifyOtp(user.id, 'reset', code);

  if (!user.email_verified_at) {
    // This account never completed an OTP login, so someone else may have created it with this
    // email. The real owner just proved they control the inbox: start from a clean account.
    const { error } = await db.auth.admin.deleteUser(user.id);
    if (error) throw error;
    const account = await createAccount(email, newPassword);
    await markEmailVerified(account.id);
    return;
  }

  const { error } = await db
    .from('credentials')
    .update({
      password_hash: await hashPassword(newPassword),
      failed_attempts: 0,
      locked_until: null,
      updated_at: new Date().toISOString(),
    })
    .eq('user_id', user.id);
  if (error) throw error;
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

export async function getAccount(userId: string) {
  const { data, error } = await db
    .from('profiles')
    .select('id, email, email_verified_at, created_at')
    .eq('id', userId)
    .single();
  if (error) throw error;
  return {
    id: data.id,
    email: data.email,
    emailVerified: !!data.email_verified_at,
    createdAt: data.created_at,
    onboardingCompleted: await hasUserDetails(userId),
  };
}