import { z } from 'zod';

const email = z.string().trim().toLowerCase().email('Enter a valid email address').max(254);

const password = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(72, 'Password must be at most 72 characters')
  .regex(/[A-Za-z]/, 'Password must include a letter')
  .regex(/\d/, 'Password must include a number');

const otpCode = z.string().regex(/^\d{6}$/, 'Enter the 6-digit code');

const passwordsMatch = (v: { password: string; confirmPassword: string }) => v.password === v.confirmPassword;
const mismatch = { path: ['confirmPassword'], message: 'Passwords do not match' };

export const signupSchema = z.object({ email, password, confirmPassword: z.string() }).refine(passwordsMatch, mismatch);

export const loginSchema = z.object({ email, password: z.string().min(1, 'Enter your password') });
export const verifyOtpSchema = z.object({ email, code: otpCode });
export const refreshSchema = z.object({ refreshToken: z.string().min(1) });

export const forgotPasswordSchema = z.object({ email });
export const resetPasswordSchema = z
  .object({ email, code: otpCode, password, confirmPassword: z.string() })
  .refine(passwordsMatch, mismatch);

const deviceId = z.string().min(8).max(100);

export const biometricEnrollSchema = z.object({
  deviceId,
  deviceName: z.string().max(100).optional(),
  publicKey: z.string().min(40).max(2000),
});
export const biometricChallengeSchema = z.object({ deviceId });
export const biometricLoginSchema = z.object({
  deviceId,
  challengeId: z.string().uuid(),
  signature: z.string().min(10).max(2000),
});