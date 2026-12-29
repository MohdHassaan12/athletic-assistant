/*
 * Unit tests for the chat coach: log analysis, plan engine and built-in replies.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { SessionRecord, WorkoutRecord } from '../src/types/index.ts';
import { analyse, nextTarget } from '../src/lib/coach/analysis.ts';
import { exerciseById, foodById } from '../src/lib/coach/catalog.ts';
import type { CoachContext } from '../src/lib/coach/context.ts';
import { localReply, urgentReply } from '../src/lib/coach/localCoach.ts';
import {
  adaptToLogs, basePlan, checkPlan, defaultProfile, foodAllowed, kcalRange, MEALS, mealTotals, proposeChange,
  type Body, type Profile,
} from '../src/lib/coach/plan.ts';

const NOW = new Date('2026-12-22T12:00:00');
const set = (daysAgo: number, reps: number, formScore: number, extra: Partial<WorkoutRecord> = {}): WorkoutRecord => {
  const d = new Date(NOW.getTime() - daysAgo * 86_400_000);
  return { timestamp: d.toISOString().slice(0, 19), userName: 'Sam', exercise: 'squat', reps, partialReps: 0, formScore, durationSec: 40, calories: 5, topIssue: 'None', ...extra };
};
const session = (timestamp: string, bmi: number, bmr = 1700): SessionRecord =>
  ({ timestamp, userName: 'Sam', bmi, bmr, staminaScore: 0, recommendedCalories: bmr * 1.375, xrMode: 'CLI' });

const HEALTHY: Body = { bmi: 22, bmr: 1700 };
const none = analyse([], [], NOW);

function context(over: { body?: Body | null; workouts?: WorkoutRecord[]; profile?: Partial<Profile> } = {}): CoachContext {
  const body = over.body === undefined ? HEALTHY : over.body;
  const progress = analyse(over.workouts ?? [], [], NOW);
  const profile = { ...defaultProfile(body), ...over.profile };
  const state = { profile, plan: basePlan(profile, body, none), dietSince: '2026-12-01', messages: [], pending: null, history: [] };
  return { userName: 'Sam', today: 'Tuesday', state, body, bodyIsNewer: false, progress, propose: (c) => proposeChange(state, c, body, progress) };
}
const foods = (c: { plan: { diet: any } }) => MEALS.flatMap((m) => c.plan.diet.meals[m]).map((i: any) => foodById.get(i.food)!);

test('every starting plan passes its own safety checks', () => {
  let n = 0;
  for (const bmi of [17, 22, 27, 36]) for (const bmr of [1100, 1400, 1700, 2300])
    for (const goal of ['lose', 'maintain', 'gain'] as const) {
      if (goal === 'lose' && bmi < 18.5) continue;
      for (const diet of ['any', 'vegetarian', 'vegan'] as const) for (const avoid of [[], ['dairy', 'gluten'], ['nuts', 'soy', 'eggs', 'fish'], ['dairy', 'gluten', 'nuts', 'eggs', 'fish', 'soy']] as Profile['avoidAllergens'][])
        for (const trainingDays of [2, 4, 6]) for (const avoidParts of [[], ['knee'], ['knee', 'shoulder', 'back', 'wrist', 'elbow']] as Profile['avoidParts'][]) {
          const p: Profile = { goal, level: (n % 3) + 1, trainingDays, diet, avoidAllergens: avoid, avoidParts };
          assert.deepEqual(checkPlan(basePlan(p, { bmi, bmr }, none), p, { bmi, bmr }), [], JSON.stringify({ p, bmi, bmr }));
          n++;
        }
    }
  assert.ok(n > 1000);
});

test('progression follows form, depth and layoffs', () => {
  assert.equal(nextTarget(8, 90, 0, 2).reps, 10);
  assert.equal(nextTarget(12, 90, 0, 2).reps, 15);
  assert.equal(nextTarget(12, 60, 0, 2).reps, 8);
  assert.equal(nextTarget(12, 85, 0.4, 2).reps, 12);
  assert.equal(nextTarget(10, 95, 0, 30).reps, 8);
  assert.equal(nextTarget(25, 95, 0, 1).reps, 25);
});

test('analysis averages the latest day and finds the usual issue', () => {
  const p = analyse([set(9, 8, 70), set(2, 10, 80, { topIssue: 'Go lower' }), set(2, 12, 90, { topIssue: 'Go lower' })], [], NOW);
  const e = p.exercises[0];
  assert.equal(e.lastReps, 11);
  assert.equal(e.lastForm, 85);
  assert.equal(e.topIssue, 'Go lower');
  assert.equal(p.setsThisWeek, 2);
  assert.equal(p.setsLastWeek, 1);
  assert.equal(p.trainingDaysThisWeek, 1);
});

test('adapting to the logs changes tracked reps, and doing it twice changes nothing more', () => {
  const ctx = context({ workouts: [set(1, 12, 92)] });
  const first = adaptToLogs(ctx.state, ctx.progress, HEALTHY, false);
  assert.ok(first.reasons.some((r) => r.startsWith('Squat: 15 reps')));
  const result = ctx.propose(first.change);
  assert.ok(result.ok);
  assert.deepEqual(adaptToLogs(result.draft, ctx.progress, HEALTHY, false).change, {});
});

test('a stalled fat-loss trend lowers calories, a fast one raises them', () => {
  const body = { bmi: 28, bmr: 1700 };
  const ctx = context({ body });
  const at = (bmi: number) => analyse([], [session('2026-12-01T08:00:00', 28), session('2026-12-22T08:00:00', bmi)], NOW, '2026-12-01');
  const kcal = ctx.state.plan.diet!.kcal;
  assert.equal(adaptToLogs(ctx.state, at(28), body, false).change.kcal, kcal - 150);
  assert.equal(adaptToLogs(ctx.state, at(26.5), body, false).change.kcal, kcal + 150);
  assert.equal(adaptToLogs(ctx.state, at(27.5), body, false).change.kcal, undefined);
});

test('unsafe or malformed changes are refused', () => {
  const ctx = context();
  for (const bad of [
    { kcal: 800 }, { kcal: 9000 }, { proteinG: 400 }, { profile: { trainingDays: 7 } },
    { meals: [{ meal: 'Lunch', items: [{ food: 'pizza', servings: 1 }] }] },
    { days: [{ day: 'Monday', focus: 'x', exercises: [{ exercise: 'squat', sets: 3, amount: 80 }] }] }, 'nonsense', {},
  ]) assert.equal(ctx.propose(bad).ok, false, JSON.stringify(bad));
  const thin = context({ body: { bmi: 17, bmr: 1300 } });
  assert.equal(thin.propose({ profile: { goal: 'lose' } }).ok, false);
  assert.equal(thin.propose({ kcal: kcalRange(HEALTHY).min }).ok, false);
});

test('a proposal never alters the current plan', () => {
  const ctx = context();
  const before = JSON.stringify(ctx.state);
  assert.ok(ctx.propose({ kcal: 2100, profile: { diet: 'vegan', avoidParts: ['knee'] } }).ok);
  assert.equal(JSON.stringify(ctx.state), before);
});

test('explicit meals that break an allergy are refused', () => {
  const ctx = context({ profile: { avoidAllergens: ['nuts'] } });
  const r = ctx.propose({ meals: [{ meal: 'Snack', items: [{ food: 'mixed_nuts', servings: 1 }] }] });
  assert.ok(!r.ok && /Mixed nuts/.test(r.errors.join()));
});

test('chat: several facts in one message', () => {
  const r = localReply("I'm vegetarian, allergic to nuts, and can only train 3 days a week", context());
  assert.ok(r.draft);
  assert.equal(r.draft.profile.diet, 'vegetarian');
  assert.deepEqual(r.draft.profile.avoidAllergens, ['nuts']);
  assert.equal(r.draft.profile.trainingDays, 3);
  for (const f of foods(r.draft)) assert.ok(foodAllowed(f, r.draft.profile), f.name);
});

test('chat: a sore knee swaps the exercises that load it', () => {
  const r = localReply('my knee hurts when I squat', context());
  assert.deepEqual(r.draft?.profile.avoidParts, ['knee']);
  for (const d of r.draft!.plan.week) for (const i of d.exercises)
    assert.ok(!exerciseById.get(i.exercise)!.stress.includes('knee'), i.exercise);
  assert.match(r.text, /doctor|physio/);
});

test('chat: calories below the safe range are refused with the range', () => {
  const r = localReply('put me on 700 calories', context());
  assert.equal(r.draft, undefined);
  assert.match(r.text, /safe range/);
});

test('chat: more protein keeps calories and raises the total', () => {
  const ctx = context();
  const r = localReply('give me more protein', ctx);
  assert.ok(r.draft, r.text);
  assert.equal(r.draft.plan.diet!.kcal, ctx.state.plan.diet!.kcal);
  assert.ok(mealTotals(r.draft.plan.diet!.meals).protein > mealTotals(ctx.state.plan.diet!.meals).protein);
});

test('chat: everyday questions answer without changing anything', () => {
  const ctx = context({ workouts: [set(1, 12, 92)] });
  for (const [q, re] of [
    ['How am I doing?', /1 set on 1 day/], ['What should I do today?', /Tuesday is/], ['what about tomorrow', /Wednesday is/],
    ['what should I eat for lunch?', /Lunch:/], ['how do I fix my squat form', /92\/100/], ['tell me a joke', /built-in mode/],
    ['I have no idea what to eat', /Lunch:/],
  ] as const) {
    const r = localReply(q, ctx);
    assert.match(r.text, re, q);
    assert.equal(r.draft, undefined, q);
  }
  assert.match(localReply('how am I doing', context()).text, /no AI Form Coach sets/);
  assert.match(localReply('what should I eat', context({ body: null })).text, /BMR/);
});

test('urgent symptoms are caught first', () => {
  assert.match(urgentReply('I get chest pain when I run')!, /emergency/);
  assert.equal(urgentReply('my chest workout was great'), null);
});
