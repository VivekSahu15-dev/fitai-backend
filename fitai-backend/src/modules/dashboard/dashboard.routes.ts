import { Router } from 'express';
import { requireAuth } from '../../middleware/auth';
import * as c from './dashboard.controller';

const router = Router();

router.get('/today', requireAuth, c.today);

export default router;