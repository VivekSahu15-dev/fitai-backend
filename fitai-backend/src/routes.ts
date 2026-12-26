import { Router } from 'express';
import { authLimiter } from './middleware/rateLimit';
import authRoutes from './modules/auth/auth.routes';
import contentRoutes from './modules/content/content.routes';
import dashboardRoutes from './modules/dashboard/dashboard.routes';
import plansRoutes from './modules/plans/plans.routes';
import profileRoutes from './modules/profile/profile.routes';
import trackingRoutes from './modules/tracking/tracking.routes';

const router = Router();

router.get('/health', (_req, res) => res.json({ status: 'ok' }));
router.use('/auth', authLimiter, authRoutes);
router.use('/profile', profileRoutes);
router.use('/plans', plansRoutes);
router.use('/tracking', trackingRoutes);
router.use('/dashboard', dashboardRoutes);
router.use(contentRoutes); // /exercises, /foods, /recipes
// Future modules: router.use('/ai', ...)

export default router;