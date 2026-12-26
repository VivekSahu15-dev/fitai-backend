import { Router } from 'express';
import { requireAuth } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import * as c from './tracking.controller';
import { finishWorkoutSchema, logSetSchema, mealLogSchema, startWorkoutSchema, waterSchema } from './tracking.schemas';

const router = Router();
router.use(requireAuth);

router.get('/water', c.getWater);
router.post('/water', validate(waterSchema), c.addWater);
router.delete('/water/:id', c.removeWater);

router.get('/meals', c.getMeals);
router.post('/meals', validate(mealLogSchema), c.logMeal);
router.delete('/meals/:id', c.removeMeal);

router.get('/workouts', c.listWorkouts);
router.post('/workouts', validate(startWorkoutSchema), c.startWorkout);
router.get('/workouts/:id', c.getWorkout);
router.post('/workouts/:id/sets', validate(logSetSchema), c.logSet);
router.post('/workouts/:id/finish', validate(finishWorkoutSchema), c.finishWorkout);

export default router;