import { Router } from 'express';
import { requireAuth } from '../../middleware/auth';
import * as c from './content.controller';

const router = Router();

router.get('/exercises', requireAuth, c.listExercises);
router.get('/exercises/recommended', requireAuth, c.recommendedExercises); // must come before :id
router.get('/exercises/:id', requireAuth, c.getExercise);

router.get('/foods', requireAuth, c.listFoods);
router.get('/foods/:id', requireAuth, c.getFood);

router.get('/recipes', requireAuth, c.listRecipes);
router.get('/recipes/:id', requireAuth, c.getRecipe);

export default router;