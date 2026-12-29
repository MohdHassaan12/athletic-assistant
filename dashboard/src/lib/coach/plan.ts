/*
 * Athletic Assistant XR — Plan Engine
 * Builds the diet and workout plan, applies requested changes to it, and
 * checks every result against fixed safety limits. Both the built-in coach
 * and the Claude coach go through proposeChange(), so neither can produce a
 * plan that breaks these rules.
 */

import { z } from 'zod';
import {
  EXERCISES, FOODS, exerciseById, foodById,
  type BodyPart, type Exercise, type Food, type MealName,
} from './catalog.ts';
import { weightPhrase, type Progress } from './analysis.ts';

export const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] as const;
export const MEALS = ['Breakfast', 'Snack', 'Lunch', 'Dinner'] as const;
const FOOD_IDS = FOODS.map((f) => f.id) as [string, ...string[]];
const EXERCISE_IDS = EXERCISES.map((e) => e.id) as [string, ...string[]];

/* ── Shapes ──────────────────────────────────────────────────────── */

const Goal = z.enum(['lose', 'maintain', 'gain']);
const ProfileShape = z.object({
  goal: Goal.describe('lose = fat loss, gain = weight or muscle gain'),
  level: z.number().int().min(1).max(3).describe('1 beginner, 2 intermediate, 3 advanced'),
  trainingDays: z.number().int().min(2).max(6).describe('Training days per week'),
  diet: z.enum(['any', 'vegetarian', 'vegan']),
  avoidAllergens: z.array(z.enum(['dairy', 'gluten', 'nuts', 'eggs', 'fish', 'soy'])).describe('Full replacement list'),
  avoidParts: z.array(z.enum(['knee', 'shoulder', 'back', 'wrist', 'elbow'])).describe('Sore areas to keep load off. Full replacement list'),
});
export type Profile = z.infer<typeof ProfileShape>;

const MealItem = z.object({ food: z.enum(FOOD_IDS), servings: z.number().min(0.25).max(3) });
export type MealItem = z.infer<typeof MealItem>;
export type Meals = Record<MealName, MealItem[]>;

const PlanItem = z.object({
  exercise: z.enum(EXERCISE_IDS),
  sets: z.number().int().min(1).max(6),
  amount: z.number().int().min(1).max(90).describe('Reps, seconds or minutes per set, depending on the exercise unit'),
});
export type PlanItem = z.infer<typeof PlanItem>;
const PlanDay = z.object({ day: z.enum(DAYS), focus: z.string().min(1).max(60), exercises: z.array(PlanItem).max(7) });
export type PlanDay = z.infer<typeof PlanDay>;

export interface Plan {
  /** Null until a BMI/BMR session exists, because calories need a BMR. */
  diet: { kcal: number; proteinG: number; meals: Meals } | null;
  week: PlanDay[];
}

/** What a coach may ask for. Everything is optional; omitted parts stay as they are. */
export const PlanChange = z.object({
  profile: ProfileShape.partial().optional().describe('Lasting facts or preferences. Changing them rebuilds the affected part of the plan'),
  kcal: z.number().int().optional().describe('New daily calorie target'),
  proteinG: z.number().int().optional().describe('New daily protein target in grams'),
  meals: z.array(z.object({ meal: z.enum(MEALS), items: z.array(MealItem).min(1).max(6) })).optional()
    .describe('Meals to replace. Servings are rescaled to fit the calorie target'),
  days: z.array(PlanDay).optional().describe('Days to replace in the week'),
});
export type PlanChange = z.infer<typeof PlanChange>;

export interface Body { bmi: number; bmr: number }

/* ── Calories ────────────────────────────────────────────────────── */

const tdee = (b: Body) => b.bmr * 1.375; /* lightly active, as in the C engine */
const UNDERWEIGHT = 18.5, HEALTHY_MAX = 24.9;

export const defaultGoal = (b: Body | null): Profile['goal'] =>
  !b ? 'maintain' : b.bmi < UNDERWEIGHT ? 'gain' : b.bmi <= HEALTHY_MAX ? 'maintain' : 'lose';

export const defaultProfile = (b: Body | null): Profile =>
  ({ goal: defaultGoal(b), level: 1, trainingDays: 4, diet: 'any', avoidAllergens: [], avoidParts: [] });

export function kcalRange(b: Body) {
  const floor = Math.max(1200, b.bmr * 0.9);
  const min = b.bmi < UNDERWEIGHT ? tdee(b) : Math.max(floor, tdee(b) - 750);
  return { min: Math.ceil(min), max: Math.floor(Math.max(min, tdee(b) + 600)) };
}

export function goalKcal(b: Body, goal: Profile['goal']): number {
  const delta = goal === 'gain' ? (b.bmi < UNDERWEIGHT ? 450 : 300)
    : goal === 'lose' ? (b.bmi > HEALTHY_MAX ? -500 : -300) : 0;
  const { min, max } = kcalRange(b);
  return Math.round(Math.min(max, Math.max(min, tdee(b) + delta)));
}

/* ── Meals ───────────────────────────────────────────────────────── */

const MEAL_TEMPLATES: Record<Profile['goal'], Record<MealName, string[]>> = {
  gain: {
    Breakfast: ['overnight_oats', 'peanut_butter', 'protein_smoothie'], Snack: ['mixed_nuts', 'banana'],
    Lunch: ['chicken_stir_fry', 'chicken_breast', 'sweet_potato'], Dinner: ['salmon', 'paneer', 'quinoa'],
  },
  maintain: {
    Breakfast: ['oatmeal', 'greek_yogurt', 'eggs'], Snack: ['apple', 'cottage_cheese'],
    Lunch: ['chicken_salad', 'quinoa', 'tomato_soup'], Dinner: ['tilapia', 'broccoli_tofu', 'lentil_soup'],
  },
  lose: {
    Breakfast: ['avocado_toast', 'greek_yogurt'], Snack: ['orange', 'cottage_cheese'],
    Lunch: ['tuna_salad', 'tomato_soup'], Dinner: ['salmon', 'broccoli_tofu'],
  },
};

const DIET_RANK = { any: 0, vegetarian: 1, vegan: 2 };
const SLOT = { Breakfast: 'breakfast', Snack: 'snack', Lunch: 'main', Dinner: 'main' } as const;
const density = (f: Food) => f.protein / f.kcal;

export const foodAllowed = (f: Food, p: Profile) =>
  DIET_RANK[f.diet] >= DIET_RANK[p.diet] && !f.allergens.some((a) => p.avoidAllergens.includes(a));

export function mealTotals(meals: Meals) {
  const t = { kcal: 0, protein: 0, carbs: 0, fat: 0 };
  for (const { food, servings } of MEALS.flatMap((m) => meals[m])) {
    const f = foodById.get(food)!;
    t.kcal += f.kcal * servings; t.protein += f.protein * servings;
    t.carbs += f.carbs * servings; t.fat += f.fat * servings;
  }
  return { kcal: Math.round(t.kcal), protein: Math.round(t.protein), carbs: Math.round(t.carbs), fat: Math.round(t.fat) };
}

const cloneMeals = (m: Meals) => structuredClone(m);

/** Scale every serving, in quarter steps, so the day lands near the calorie target. */
function fitMeals(meals: Meals, kcal: number): Meals {
  const out = cloneMeals(meals);
  const total = MEALS.flatMap((m) => out[m]).reduce((a, i) => a + foodById.get(i.food)!.kcal * i.servings, 0);
  const items = MEALS.flatMap((m) => out[m]);
  if (!total) return out;
  for (const i of items) i.servings = Math.min(3, Math.max(0.25, Math.round((i.servings * kcal * 4) / total) / 4));
  /* Rounding can drift; nudge the serving that closes the gap best until none helps. */
  for (let n = 0; n < 40; n++) {
    const gap = kcal - mealTotals(out).kcal;
    const step = gap > 0 ? 0.25 : -0.25;
    const best = items
      .filter((i) => i.servings + step >= 0.25 && i.servings + step <= 3)
      .map((i) => ({ i, left: Math.abs(gap - step * foodById.get(i.food)!.kcal) }))
      .sort((a, b) => a.left - b.left)[0];
    if (!best || best.left >= Math.abs(gap)) break;
    best.i.servings += step;
  }
  return out;
}

/** Replace foods that break the diet or allergens with the closest allowed one. */
function swapForbidden(meals: Meals, p: Profile): Meals {
  const out = cloneMeals(meals);
  const used = new Set(MEALS.flatMap((m) => out[m]).map((i) => i.food).filter((id) => foodAllowed(foodById.get(id)!, p)));
  for (const meal of MEALS) {
    out[meal] = out[meal].flatMap((item) => {
      const f = foodById.get(item.food)!;
      if (foodAllowed(f, p)) return [item];
      const pick = FOODS
        .filter((c) => c.slots.includes(SLOT[meal]) && foodAllowed(c, p) && !used.has(c.id))
        .sort((a, b) => Math.abs(density(a) - density(f)) - Math.abs(density(b) - density(f)))[0];
      if (!pick) return [];
      used.add(pick.id);
      return [{ food: pick.id, servings: item.servings }];
    });
    if (out[meal].length === 0) {
      const any = FOODS.find((c) => c.slots.includes(SLOT[meal]) && foodAllowed(c, p));
      if (any) out[meal].push({ food: any.id, servings: 1 });
    }
  }
  return out;
}

/** Swap the least protein-dense foods for denser ones until the target is met. */
function raiseProtein(meals: Meals, kcal: number, proteinG: number, p: Profile): Meals {
  let out = fitMeals(meals, kcal);
  for (let n = 0; n < 12 && mealTotals(out).protein < proteinG; n++) {
    const used = new Set(MEALS.flatMap((m) => out[m]).map((i) => i.food));
    let best: { meal: MealName; index: number; food: string; gain: number } | null = null;
    for (const meal of MEALS) out[meal].forEach((item, index) => {
      for (const c of FOODS) {
        if (used.has(c.id) || !c.slots.includes(SLOT[meal]) || !foodAllowed(c, p)) continue;
        const gain = density(c) - density(foodById.get(item.food)!);
        if (gain > 0 && (!best || gain > best.gain)) best = { meal, index, food: c.id, gain };
      }
    });
    if (!best) break;
    const { meal, index, food } = best as { meal: MealName; index: number; food: string };
    const next = cloneMeals(out);
    next[meal][index] = { food, servings: 1 };
    out = fitMeals(next, kcal);
  }
  return out;
}

function baseDiet(p: Profile, body: Body): NonNullable<Plan['diet']> {
  const kcal = goalKcal(body, p.goal);
  const t = MEAL_TEMPLATES[p.goal];
  const template = Object.fromEntries(MEALS.map((m) => [m, t[m].map((food) => ({ food, servings: 1 }))])) as Meals;
  const target = Math.round((0.2 * kcal) / 4); /* 20% of calories, as in the C engine */
  const meals = raiseProtein(swapForbidden(template, p), kcal, target, p);
  return { kcal, proteinG: Math.min(target, mealTotals(meals).protein), meals };
}

/* ── Workout week ────────────────────────────────────────────────── */

const SESSIONS: Record<Profile['goal'], { focus: string; exercises: string[] }[]> = {
  gain: [
    { focus: 'Upper body strength', exercises: ['pushup', 'row', 'curl'] },
    { focus: 'Lower body strength', exercises: ['squat', 'lunge', 'glute_bridge'] },
    { focus: 'Full body', exercises: ['squat', 'pushup', 'row'] },
    { focus: 'Arms and core', exercises: ['curl', 'plank', 'dead_bug'] },
  ],
  maintain: [
    { focus: 'Push and core', exercises: ['pushup', 'shoulder_press', 'plank'] },
    { focus: 'Cardio', exercises: ['jog'] },
    { focus: 'Pull and arms', exercises: ['row', 'band_pull_apart', 'curl'] },
    { focus: 'Legs and core', exercises: ['squat', 'glute_bridge', 'dead_bug'] },
  ],
  lose: [
    { focus: 'Cardio', exercises: ['brisk_walk'] },
    { focus: 'Full body resistance', exercises: ['squat', 'pushup', 'row'] },
    { focus: 'Cardio intervals', exercises: ['intervals'] },
    { focus: 'Resistance and stretch', exercises: ['squat', 'curl', 'stretch'] },
  ],
};
const DAY_SLOTS: Record<number, number[]> = {
  2: [0, 3], 3: [0, 2, 4], 4: [0, 2, 3, 5], 5: [0, 1, 3, 4, 5], 6: [0, 1, 2, 3, 4, 5],
};

const exerciseAllowed = (e: Exercise, p: Profile) => !e.stress.some((s) => p.avoidParts.includes(s as BodyPart));

function defaultItem(e: Exercise, level: number): PlanItem {
  const i = level - 1;
  if (e.unit === 'min') return { exercise: e.id, sets: 1, amount: e.group === 'mobility' ? 10 : [25, 35, 45][i] };
  if (e.unit === 'sec') return { exercise: e.id, sets: 3, amount: [20, 40, 60][i] };
  return { exercise: e.id, sets: [3, 3, 4][i], amount: [8, 12, 15][i] };
}

const isStrength = (e: Exercise) => !['cardio', 'mobility'].includes(e.group);

/** Drop load from sore areas: same muscle group first, then any safe exercise of that kind. */
function swapSore(items: PlanItem[], p: Profile): PlanItem[] {
  const out: PlanItem[] = [];
  for (const item of items) {
    const e = exerciseById.get(item.exercise)!;
    if (exerciseAllowed(e, p)) { out.push(item); continue; }
    const taken = new Set([...items, ...out].map((x) => x.exercise));
    const options = EXERCISES.filter((c) => exerciseAllowed(c, p) && !taken.has(c.id) && isStrength(c) === isStrength(e));
    const pick = options.find((c) => c.group === e.group) ?? options[0];
    if (pick) out.push(defaultItem(pick, p.level));
  }
  return out;
}

function baseWeek(p: Profile, progress: Progress): PlanDay[] {
  const next = new Map(progress.exercises.map((e) => [e.exercise, e.nextReps]));
  const slots = DAY_SLOTS[p.trainingDays];
  const recovery = DAYS.findIndex((_, i) => !slots.includes(i));
  return DAYS.map((day, i) => {
    const n = slots.indexOf(i);
    if (n < 0) return i === recovery && p.trainingDays < 6
      ? { day, focus: 'Active recovery', exercises: [{ exercise: 'brisk_walk', sets: 1, amount: 15 }] }
      : { day, focus: 'Rest', exercises: [] };
    const s = SESSIONS[p.goal][n % 4];
    const items = swapSore(s.exercises.map((id) => defaultItem(exerciseById.get(id)!, p.level)), p);
    for (const it of items) it.amount = next.get(it.exercise) ?? it.amount;
    return { day, focus: s.focus, exercises: items };
  });
}

export const basePlan = (p: Profile, body: Body | null, progress: Progress): Plan =>
  ({ diet: body ? baseDiet(p, body) : null, week: baseWeek(p, progress) });

/* ── Changes ─────────────────────────────────────────────────────── */

export interface ProposalDraft { profile: Profile; plan: Plan; changes: string[] }
export type ProposalResult = { ok: true; draft: ProposalDraft } | { ok: false; errors: string[] };

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export function proposeChange(
  current: { profile: Profile; plan: Plan }, input: unknown, body: Body | null, progress: Progress,
): ProposalResult {
  const parsed = PlanChange.safeParse(input);
  if (!parsed.success)
    return { ok: false, errors: parsed.error.issues.map((i) => `${i.path.join('.') || 'change'}: ${i.message}`) };
  const change = parsed.data;
  const patch = Object.fromEntries(Object.entries(change.profile ?? {}).filter(([, v]) => v !== undefined));
  const profile: Profile = { ...current.profile, ...patch };
  const plan = structuredClone(current.plan);
  const changed = (...keys: (keyof Profile)[]) => keys.some((k) => !same(profile[k], current.profile[k]));

  if (!body && (change.kcal || change.proteinG || change.meals))
    return { ok: false, errors: ['There is no BMI/BMR session yet, so diet targets cannot be set. Run the C app once and save the session first.'] };
  if (body && profile.goal === 'lose' && body.bmi < UNDERWEIGHT)
    return { ok: false, errors: ['BMI is already below 18.5, so a weight-loss plan is not safe. Suggest seeing a doctor or dietitian.'] };

  if (changed('goal', 'level', 'trainingDays')) plan.week = baseWeek(profile, progress);
  else if (changed('avoidParts')) {
    /* Clearing a sore area rebuilds the week; adding one only swaps what it affects. */
    const cleared = current.profile.avoidParts.some((x) => !profile.avoidParts.includes(x));
    plan.week = cleared ? baseWeek(profile, progress)
      : plan.week.map((d) => ({ ...d, exercises: swapSore(d.exercises, profile) }));
  }
  for (const d of change.days ?? []) plan.week[DAYS.indexOf(d.day)] = d;

  if (body && plan.diet) {
    if (changed('goal')) plan.diet = baseDiet(profile, body);
    const diet = plan.diet;
    if (change.kcal) diet.kcal = change.kcal;
    for (const m of change.meals ?? []) diet.meals[m.meal] = m.items;
    /* Explicit meals must obey the diet; existing ones are swapped to match it. */
    const touched = changed('diet', 'avoidAllergens');
    const explicit = new Set((change.meals ?? []).map((m) => m.meal));
    if (touched) {
      const swapped = swapForbidden(diet.meals, profile);
      for (const m of MEALS) if (!explicit.has(m)) diet.meals[m] = swapped[m];
    }
    if (change.proteinG) diet.proteinG = change.proteinG;
    if (change.kcal || change.meals || touched || change.proteinG) {
      diet.meals = change.proteinG && !change.meals
        ? raiseProtein(diet.meals, diet.kcal, diet.proteinG, profile)
        : fitMeals(diet.meals, diet.kcal);
      /* A stricter diet or fewer calories may not reach the old target; show the real figure. */
      if (!change.proteinG) diet.proteinG = Math.min(diet.proteinG, mealTotals(diet.meals).protein);
    }
  }

  const errors = checkPlan(plan, profile, body);
  if (errors.length) return { ok: false, errors };
  const changes = describeChanges(current, { profile, plan });
  if (!changes.length) return { ok: false, errors: ['That matches the current plan, so there is nothing to change.'] };
  return { ok: true, draft: { profile, plan, changes } };
}

/** Hard limits. Returns readable problems, empty when the plan is acceptable. */
export function checkPlan(plan: Plan, p: Profile, body: Body | null): string[] {
  const errors: string[] = [];
  if (plan.diet && body) {
    const { kcal, proteinG, meals } = plan.diet;
    const { min, max } = kcalRange(body);
    if (kcal < min || kcal > max) errors.push(`${kcal} kcal is outside the safe range of ${min} to ${max} kcal a day for this profile.`);
    if (proteinG * 4 > kcal * 0.35) errors.push(`${proteinG} g of protein is more than 35% of calories. The most allowed is ${Math.floor((kcal * 0.35) / 4)} g.`);
    for (const { food } of MEALS.flatMap((m) => meals[m])) {
      const f = foodById.get(food)!;
      if (!foodAllowed(f, p)) errors.push(`${f.name} does not fit the diet or allergens in the profile.`);
    }
    const t = mealTotals(meals);
    if (!errors.length && Math.abs(t.kcal - kcal) > kcal * 0.1) errors.push(`Meals add up to ${t.kcal} kcal, too far from the ${kcal} kcal target. Use more or different foods.`);
    if (!errors.length && t.protein < proteinG * 0.95) errors.push(`These foods only reach ${t.protein} g of protein, below the ${proteinG} g target.`);
  }
  const training = plan.week.filter((d) => d.exercises.some((i) => isStrength(exerciseById.get(i.exercise)!) || i.amount >= 20));
  if (training.length > 6) errors.push('Keep at least one rest or easy day each week.');
  for (const d of plan.week) for (const i of d.exercises) {
    const e = exerciseById.get(i.exercise)!;
    if (!exerciseAllowed(e, p)) errors.push(`${d.day}: ${e.name} loads a sore area.`);
    if (e.unit === 'reps' && i.amount > 30) errors.push(`${d.day}: ${e.name} is limited to 30 reps per set.`);
    if (e.unit === 'min' && i.sets * i.amount > 90) errors.push(`${d.day}: ${e.name} is limited to 90 minutes.`);
  }
  return errors;
}

/* ── Adapting to the logs ────────────────────────────────────────── */

/** Work out what the logs say should change. Running it twice on the same logs changes nothing more. */
export function adaptToLogs(
  current: { profile: Profile; plan: Plan }, progress: Progress, body: Body | null, bodyIsNewer: boolean,
): { change: PlanChange; reasons: string[] } {
  const reasons: string[] = [];
  const change: PlanChange = {};

  const byId = new Map(progress.exercises.map((e) => [e.exercise, e]));
  const moved = new Set<string>();
  const days = current.plan.week.flatMap((d) => {
    let touched = false;
    const exercises = d.exercises.map((i) => {
      const e = byId.get(i.exercise);
      if (!e || e.nextReps === i.amount) return i;
      touched = true;
      moved.add(i.exercise);
      return { ...i, amount: e.nextReps };
    });
    return touched ? [{ ...d, exercises }] : [];
  });
  if (days.length) change.days = days;
  for (const id of Array.from(moved)) {
    const e = byId.get(id)!;
    reasons.push(`${e.name}: ${e.nextReps} reps next, because ${e.nextReason}.`);
  }

  if (body && current.plan.diet) {
    const { goal } = current.profile;
    const kcal = current.plan.diet.kcal;
    const range = kcalRange(body);
    let target = kcal;
    let why = '';
    const w = progress.weightTrend;
    if (w) {
      const pct = w.weeklyPct;
      const step = goal === 'lose' ? (pct > -0.1 ? -150 : pct < -1 ? 150 : 0)
        : goal === 'gain' ? (pct < 0.1 ? 150 : pct > 0.7 ? -150 : 0)
          : pct > 0.3 ? -150 : pct < -0.3 ? 150 : 0;
      target = kcal + step;
      why = `your weight ${weightPhrase(pct)} over ${w.days} days, and your goal is ${goal === 'maintain' ? 'to stay where you are' : goal === 'lose' ? 'fat loss' : 'weight gain'}`;
    } else if (bodyIsNewer && Math.abs(goalKcal(body, goal) - kcal) >= 50) {
      target = goalKcal(body, goal);
      why = 'your latest BMI/BMR session changed your calorie needs';
    }
    target = Math.min(range.max, Math.max(range.min, target));
    if (target !== kcal) {
      change.kcal = target;
      reasons.push(`Calories: ${kcal} to ${target} kcal, because ${why || 'the old target is outside your safe range'}.`);
    }
  }
  return { change, reasons };
}

/* ── Describing plans ────────────────────────────────────────────── */

export function formatItem(i: PlanItem): string {
  const e = exerciseById.get(i.exercise)!;
  return e.unit === 'min' && i.sets === 1 ? `${e.name} ${i.amount} min` : `${e.name} ${i.sets}×${i.amount}${e.unit === 'reps' ? '' : ` ${e.unit}`}`;
}
export const formatDay = (d: PlanDay) => (d.exercises.length ? `${d.focus}: ${d.exercises.map(formatItem).join(', ')}` : d.focus);
export const formatFood = (i: MealItem) => `${foodById.get(i.food)!.name}${i.servings === 1 ? '' : ` ×${i.servings}`}`;

const GOAL_LABEL = { lose: 'fat loss', maintain: 'maintenance', gain: 'weight gain' };
const list = (xs: string[]) => (xs.length ? xs.join(', ') : 'none');

function describeChanges(a: { profile: Profile; plan: Plan }, b: { profile: Profile; plan: Plan }): string[] {
  const out: string[] = [];
  const p = a.profile, q = b.profile;
  if (p.goal !== q.goal) out.push(`Goal: ${GOAL_LABEL[p.goal]} → ${GOAL_LABEL[q.goal]}`);
  if (p.level !== q.level) out.push(`Level: ${p.level} → ${q.level}`);
  if (p.trainingDays !== q.trainingDays) out.push(`Training days: ${p.trainingDays} → ${q.trainingDays} a week`);
  if (p.diet !== q.diet) out.push(`Diet: ${p.diet} → ${q.diet}`);
  if (!same(p.avoidAllergens, q.avoidAllergens)) out.push(`Foods to avoid: ${list(p.avoidAllergens)} → ${list(q.avoidAllergens)}`);
  if (!same(p.avoidParts, q.avoidParts)) out.push(`Sore areas: ${list(p.avoidParts)} → ${list(q.avoidParts)}`);
  const d = a.plan.diet, e = b.plan.diet;
  if (d && e) {
    if (d.kcal !== e.kcal) out.push(`Calories: ${d.kcal} → ${e.kcal} kcal`);
    if (d.proteinG !== e.proteinG) out.push(`Protein target: ${d.proteinG} → ${e.proteinG} g`);
    for (const m of MEALS) if (!same(d.meals[m], e.meals[m])) out.push(`${m}: ${e.meals[m].map(formatFood).join(', ')}`);
  }
  DAYS.forEach((day, i) => {
    if (!same(a.plan.week[i], b.plan.week[i])) out.push(`${day}: ${formatDay(b.plan.week[i])}`);
  });
  return out;
}

/** Plain-text plan, used by the C app's coach menu and as context for the AI. */
export function planText(profile: Profile, plan: Plan): string {
  const lines = [`Goal: ${GOAL_LABEL[profile.goal]}, ${profile.trainingDays} training days a week`, ''];
  if (plan.diet) {
    const t = mealTotals(plan.diet.meals);
    lines.push(`Daily target: ${plan.diet.kcal} kcal, ${plan.diet.proteinG} g protein`);
    lines.push(`Meals add up to: ${t.kcal} kcal, P ${t.protein} g, C ${t.carbs} g, F ${t.fat} g`);
    for (const m of MEALS) lines.push(`  ${m}: ${plan.diet.meals[m].map(formatFood).join(', ')}`);
    lines.push('');
  }
  for (const d of plan.week) lines.push(`  ${d.day}: ${formatDay(d)}`);
  return lines.join('\n');
}
