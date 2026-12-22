import { Router } from 'express';
import { requireAuth } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import * as c from './auth.controller';
import {
  biometricChallengeSchema, biometricEnrollSchema, biometricLoginSchema,
  loginSchema, refreshSchema, signupSchema, verifyOtpSchema,
} from './auth.schemas';

const router = Router();

router.post('/signup', validate(signupSchema), c.signup);
router.post('/signup/verify', validate(verifyOtpSchema), c.verifySignup);
router.post('/login', validate(loginSchema), c.login);
router.post('/login/verify', validate(verifyOtpSchema), c.verifyLogin);
router.post('/refresh', validate(refreshSchema), c.refresh);
router.post('/logout', requireAuth, c.logout);
router.get('/me', requireAuth, c.me);

router.post('/biometric/enroll', requireAuth, validate(biometricEnrollSchema), c.biometricEnroll);
router.post('/biometric/challenge', validate(biometricChallengeSchema), c.biometricChallenge);
router.post('/biometric/login', validate(biometricLoginSchema), c.biometricLogin);
router.delete('/biometric/devices/:deviceId', requireAuth, c.biometricRevoke);

export default router;