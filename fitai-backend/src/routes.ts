import { Router } from 'express';
import { authLimiter } from './middleware/rateLimit';
import authRoutes from './modules/auth/auth.routes';

const router = Router();

router.get('/health', (_req, res) => res.json({ status: 'ok' }));
router.use('/auth', authLimiter, authRoutes);
// Future modules: router.use('/profile', ...), router.use('/plans', ...), router.use('/ai', ...)

export default router;