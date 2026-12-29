/*
 * Athletic Assistant XR — Coach Catalogue
 * The foods and exercises the coach may use. The nutrition values are the
 * same 30 items as core/src/diet_plan.c, so the numbers in a plan always come from
 * this table and never from the language model.
 */

export type Allergen = 'dairy' | 'gluten' | 'nuts' | 'eggs' | 'fish' | 'soy';
export type Diet = 'any' | 'vegetarian' | 'vegan';
export type MealName = 'Breakfast' | 'Snack' | 'Lunch' | 'Dinner';
type Slot = 'breakfast' | 'snack' | 'main';

export interface Food {
  id: string;
  name: string;
  kcal: number;
  fat: number;
  protein: number;
  carbs: number;
  slots: Slot[];
  /** Strictest diet this food fits. */
  diet: Diet;
  /** Likely allergens in a typical recipe. A guide only: labels vary. */
  allergens: Allergen[];
}

const food = (
  id: string, name: string, kcal: number, fat: number, protein: number, carbs: number,
  slots: Slot[], diet: Diet, allergens: Allergen[] = [],
): Food => ({ id, name, kcal, fat, protein, carbs, slots, diet, allergens });

export const FOODS: Food[] = [
  food('oatmeal', 'Oatmeal (1 cup cooked)', 300, 5, 5, 58, ['breakfast'], 'vegan', ['gluten']),
  food('toast', 'Whole-wheat toast (2 slices)', 200, 2, 7, 36, ['breakfast', 'snack'], 'vegan', ['gluten']),
  food('greek_yogurt', 'Greek yogurt with berries', 150, 2, 12, 18, ['breakfast', 'snack'], 'vegetarian', ['dairy']),
  food('chicken_salad', 'Salad with grilled chicken', 300, 10, 28, 12, ['main'], 'any'),
  food('tomato_soup', 'Tomato soup with salad', 220, 5, 8, 28, ['main'], 'vegan'),
  food('turkey_sandwich', 'Whole-grain sandwich (turkey)', 370, 9, 22, 40, ['main'], 'any', ['gluten']),
  food('salmon', 'Baked salmon + roasted veg', 420, 16, 36, 18, ['main'], 'any', ['fish']),
  food('chicken_stir_fry', 'Chicken stir-fry + brown rice', 460, 10, 32, 50, ['main'], 'any', ['soy', 'gluten']),
  food('lentil_soup', 'Lentil soup (2 cups)', 310, 4, 18, 48, ['main'], 'vegan'),
  food('apple', 'Apple', 95, 0, 0, 25, ['breakfast', 'snack'], 'vegan'),
  food('banana', 'Banana', 105, 0, 1, 27, ['breakfast', 'snack'], 'vegan'),
  food('orange', 'Orange', 62, 0, 1, 15, ['breakfast', 'snack'], 'vegan'),
  food('grapefruit', 'Grapefruit (half)', 52, 0, 1, 13, ['breakfast', 'snack'], 'vegan'),
  food('berries', 'Mixed berries (1 cup)', 70, 0, 1, 17, ['breakfast', 'snack'], 'vegan'),
  food('peanut_butter', 'Peanut butter (2 tbsp)', 190, 16, 8, 6, ['breakfast', 'snack'], 'vegan', ['nuts']),
  food('eggs', 'Boiled eggs (2)', 155, 10, 13, 1, ['breakfast', 'snack', 'main'], 'vegetarian', ['eggs']),
  food('chicken_breast', 'Grilled chicken breast (150g)', 250, 5, 46, 0, ['main'], 'any'),
  food('quinoa', 'Quinoa bowl (1 cup)', 220, 3, 8, 39, ['breakfast', 'main'], 'vegan'),
  food('avocado_toast', 'Avocado toast', 280, 15, 6, 28, ['breakfast', 'snack'], 'vegan', ['gluten']),
  food('cottage_cheese', 'Cottage cheese (1 cup)', 180, 5, 26, 7, ['breakfast', 'snack'], 'vegetarian', ['dairy']),
  food('protein_smoothie', 'Protein smoothie (whey + banana)', 280, 3, 25, 35, ['breakfast', 'snack'], 'vegetarian', ['dairy']),
  food('sweet_potato', 'Sweet potato (medium, baked)', 130, 0, 3, 30, ['breakfast', 'snack', 'main'], 'vegan'),
  food('broccoli_tofu', 'Steamed broccoli + tofu', 200, 6, 14, 14, ['main', 'snack'], 'vegan', ['soy']),
  food('mixed_nuts', 'Mixed nuts (30g)', 180, 16, 5, 6, ['breakfast', 'snack'], 'vegan', ['nuts']),
  food('paneer', 'Whole-milk paneer (100g)', 265, 20, 18, 3, ['main', 'snack'], 'vegetarian', ['dairy']),
  food('tuna_salad', 'Tuna salad (canned tuna + veg)', 240, 5, 32, 10, ['main'], 'any', ['fish', 'eggs']),
  food('chana_masala', 'Chana masala (1 bowl)', 280, 7, 15, 40, ['main', 'snack'], 'vegan'),
  food('dal_rice', 'Dal tadka + brown rice', 340, 6, 14, 56, ['main'], 'vegetarian', ['dairy']),
  food('overnight_oats', 'Overnight oats with chia', 320, 9, 11, 48, ['breakfast'], 'vegetarian', ['dairy', 'gluten']),
  food('tilapia', 'Grilled fish (tilapia, 150g)', 200, 4, 38, 0, ['main'], 'any', ['fish']),
];

export type BodyPart = 'knee' | 'shoulder' | 'back' | 'wrist' | 'elbow';
export type Unit = 'reps' | 'sec' | 'min';
type Group = 'legs' | 'push' | 'pull' | 'arms' | 'core' | 'cardio' | 'mobility';

export interface Exercise {
  id: string;
  name: string;
  group: Group;
  unit: Unit;
  /** Joints or areas it loads most, used to swap it out when one is sore. */
  stress: BodyPart[];
  /** True when the webcam form coach can count and score it. */
  tracked?: boolean;
}

export const EXERCISES: Exercise[] = [
  { id: 'squat', name: 'Squat', group: 'legs', unit: 'reps', stress: ['knee', 'back'], tracked: true },
  { id: 'lunge', name: 'Lunge (each leg)', group: 'legs', unit: 'reps', stress: ['knee'] },
  { id: 'glute_bridge', name: 'Glute bridge', group: 'legs', unit: 'reps', stress: [] },
  { id: 'pushup', name: 'Push-up', group: 'push', unit: 'reps', stress: ['shoulder', 'wrist', 'elbow'], tracked: true },
  { id: 'shoulder_press', name: 'Shoulder press', group: 'push', unit: 'reps', stress: ['shoulder', 'elbow'] },
  { id: 'row', name: 'Bent-over row', group: 'pull', unit: 'reps', stress: ['back', 'elbow'] },
  { id: 'band_pull_apart', name: 'Band pull-apart', group: 'pull', unit: 'reps', stress: ['shoulder'] },
  { id: 'curl', name: 'Bicep curl', group: 'arms', unit: 'reps', stress: ['elbow', 'wrist'], tracked: true },
  { id: 'plank', name: 'Plank', group: 'core', unit: 'sec', stress: ['shoulder', 'wrist', 'elbow'] },
  { id: 'dead_bug', name: 'Dead bug (each side)', group: 'core', unit: 'reps', stress: [] },
  { id: 'brisk_walk', name: 'Brisk walk', group: 'cardio', unit: 'min', stress: [] },
  { id: 'cycle', name: 'Cycling', group: 'cardio', unit: 'min', stress: [] },
  { id: 'jog', name: 'Jog', group: 'cardio', unit: 'min', stress: ['knee'] },
  { id: 'intervals', name: 'Walk/jog intervals', group: 'cardio', unit: 'min', stress: ['knee'] },
  { id: 'stretch', name: 'Full-body stretch', group: 'mobility', unit: 'min', stress: [] },
  { id: 'yoga', name: 'Yoga', group: 'mobility', unit: 'min', stress: ['wrist'] },
];

export const foodById = new Map(FOODS.map((f) => [f.id, f]));
export const exerciseById = new Map(EXERCISES.map((e) => [e.id, e]));
