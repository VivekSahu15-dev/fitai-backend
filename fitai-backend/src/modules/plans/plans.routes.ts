import { Router } from 'express';
import { requireAuth } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import * as c from './plans.controller';
import { generateSchema, swapExerciseSchema, swapMealSchema } from './plans.schemas';

const router = Router();

router.post('/generate', requireAuth, validate(generateSchema), c.generate);
router.get('/:type/current', requireAuth, c.current);
router.get('/:type/history', requireAuth, c.history);
router.post('/:type/restore/:version', requireAuth, c.restore);
router.post('/diet/meals/:mealId/swap', requireAuth, validate(swapMealSchema), c.swapMeal);
router.post('/workout/items/:itemId/swap', requireAuth, validate(swapExerciseSchema), c.swapExercise);

export default router;