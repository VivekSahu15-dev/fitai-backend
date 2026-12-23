import { Router } from 'express';
import { requireAuth } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import * as c from './profile.controller';
import { userDetailsSchema } from './profile.schemas';

const router = Router();

router.get('/', requireAuth, c.getProfile);
router.put('/', requireAuth, validate(userDetailsSchema), c.saveProfile);

export default router;