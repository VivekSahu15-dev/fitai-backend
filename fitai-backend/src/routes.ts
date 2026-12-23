import { Router } from 'express';
import { authLimiter } from './middleware/rateLimit';
import authRoutes from './modules/auth/auth.routes';
import profileRoutes from './modules/profile/profile.routes';

const router = Router();

router.get('/health', (_req, res) => res.json({ status: 'ok' }));
router.use('/auth', authLimiter, authRoutes);
router.use('/profile', profileRoutes);
// Future modules: router.use('/plans', ...), router.use('/ai', ...)

export default router;