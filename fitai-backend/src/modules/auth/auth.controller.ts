import { Request, Response } from 'express';
import { OTP_TTL_SECONDS } from './otp.service';
import * as auth from './auth.service';
import * as biometric from './biometric.service';

export const signup = async (req: Request, res: Response) => {
  await auth.signup(req.body.email, req.body.password);
  res.status(201).json({ email: req.body.email, otpExpiresInSeconds: OTP_TTL_SECONDS });
};

export const verifySignup = async (req: Request, res: Response) => {
  res.json(await auth.verifySignup(req.body.email, req.body.code));
};

export const login = async (req: Request, res: Response) => {
  await auth.login(req.body.email, req.body.password);
  res.json({ otpRequired: true, email: req.body.email, otpExpiresInSeconds: OTP_TTL_SECONDS });
};

export const verifyLogin = async (req: Request, res: Response) => {
  res.json(await auth.verifyLogin(req.body.email, req.body.code));
};

export const refresh = async (req: Request, res: Response) => {
  res.json(await auth.refresh(req.body.refreshToken));
};

export const logout = async (req: Request, res: Response) => {
  await auth.logout(req.token!);
  res.status(204).end();
};

export const me = async (req: Request, res: Response) => {
  res.json(await auth.getProfile(req.user!.id));
};

export const biometricEnroll = async (req: Request, res: Response) => {
  await biometric.enrollDevice(req.user!.id, req.body);
  res.status(201).json({ enrolled: true });
};

export const biometricChallenge = async (req: Request, res: Response) => {
  res.json(await biometric.createChallenge(req.body.deviceId));
};

export const biometricLogin = async (req: Request, res: Response) => {
  res.json(await biometric.biometricLogin(req.body));
};

export const biometricRevoke = async (req: Request, res: Response) => {
  await biometric.revokeDevice(req.user!.id, String(req.params.deviceId));
  res.status(204).end();
};