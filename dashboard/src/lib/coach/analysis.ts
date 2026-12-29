/*
 * Athletic Assistant XR — Training Log Analysis
 * Turns the raw workout and session logs into the facts the coach reasons
 * about. Pure functions, no I/O, so they are easy to test.
 */

import type { SessionRecord, WorkoutRecord } from '../../types';
import { exerciseById } from './catalog.ts';

const DAY = 86_400_000;

export interface ExerciseProgress {
  exercise: string;
  name: string;
  sets: number;
  bestReps: number;
  lastDate: string;
  daysSince: number;
  /** Averages over the most recent day this exercise was trained. */
  lastReps: number;
  lastForm: number;
  partialShare: number;
  /** Change in form score, newest 3 sets against the 3 before. Null if too few sets. */
  formTrend: number | null;
  topIssue: string | null;
  nextReps: number;
  nextReason: string;
}

export interface Progress {
  exercises: ExerciseProgress[];
  setsThisWeek: number;
  setsLastWeek: number;
  trainingDaysThisWeek: number;
  /** BMI change per week in percent; height is fixed, so this equals weight change. */
  weightTrend: { weeklyPct: number; days: number } | null;
}

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

/** Same progression rules as the coaching tip in core/src/data_logger.c, plus a layoff rule. */
export function nextTarget(reps: number, form: number, partialShare: number, daysSince: number) {
  const clamp = (n: number) => Math.min(25, Math.max(3, Math.round(n)));
  if (daysSince > 14)
    return { reps: clamp(reps * 0.8), reason: `${daysSince} days since your last set, so restart about 20% lighter` };
  if (form < 70)
    return { reps: clamp((reps * 2) / 3), reason: `form was ${Math.round(form)}/100, so do fewer, cleaner reps` };
  if (partialShare > 0.25)
    return { reps: clamp(reps), reason: `${Math.round(partialShare * 100)}% of reps were partial, so hold here until they reach full depth` };
  if (reps >= 25)
    return { reps: 25, reason: 'you are at 25 reps, so add weight or slow the tempo instead of adding reps' };
  return { reps: clamp(reps + (reps < 10 ? 2 : 3)), reason: `form was ${Math.round(form)}/100, so you are ready for more reps` };
}

export function weightPhrase(weeklyPct: number): string {
  return Math.abs(weeklyPct) < 0.1 ? 'has held steady' : `has ${weeklyPct > 0 ? 'gone up' : 'gone down'} about ${Math.abs(weeklyPct).toFixed(1)}% a week`;
}

export function analyse(
  workouts: WorkoutRecord[], sessions: SessionRecord[], now: Date, dietSince?: string,
): Progress {
  const valid = workouts.filter((w) => Number.isFinite(Date.parse(w.timestamp)) && w.reps + w.partialReps > 0);
  const age = (w: { timestamp: string }) => (now.getTime() - Date.parse(w.timestamp)) / DAY;

  const exercises: ExerciseProgress[] = [];
  for (const id of Array.from(new Set(valid.map((w) => w.exercise)))) {
    const sets = valid.filter((w) => w.exercise === id).sort((a, b) => a.timestamp.localeCompare(b.timestamp));
    const last = sets[sets.length - 1];
    const recent = sets.filter((w) => w.timestamp.slice(0, 10) === last.timestamp.slice(0, 10));
    const lastReps = mean(recent.map((w) => w.reps));
    const lastForm = mean(recent.map((w) => w.formScore));
    const partial = recent.reduce((a, w) => a + w.partialReps, 0);
    const partialShare = partial / recent.reduce((a, w) => a + w.reps + w.partialReps, 0);
    const daysSince = Math.max(0, Math.floor(age(last)));

    const issues = new Map<string, number>();
    for (const w of sets.slice(-6)) if (w.topIssue !== 'None') issues.set(w.topIssue, (issues.get(w.topIssue) ?? 0) + 1);
    const topIssue = Array.from(issues).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;

    const next = nextTarget(lastReps, lastForm, partialShare, daysSince);
    exercises.push({
      exercise: id,
      name: exerciseById.get(id)?.name ?? id,
      sets: sets.length,
      bestReps: Math.max(...sets.map((w) => w.reps)),
      lastDate: last.timestamp.slice(0, 10),
      daysSince,
      lastReps: Math.round(lastReps),
      lastForm: Math.round(lastForm),
      partialShare,
      formTrend: sets.length >= 6
        ? Math.round(mean(sets.slice(-3).map((w) => w.formScore)) - mean(sets.slice(-6, -3).map((w) => w.formScore)))
        : null,
      topIssue,
      nextReps: next.reps,
      nextReason: next.reason,
    });
  }

  const week = valid.filter((w) => age(w) < 7);
  return {
    exercises,
    setsThisWeek: week.length,
    setsLastWeek: valid.filter((w) => age(w) >= 7 && age(w) < 14).length,
    trainingDaysThisWeek: new Set(week.map((w) => w.timestamp.slice(0, 10))).size,
    weightTrend: weightTrend(sessions, dietSince),
  };
}

/** Needs two readings at least 14 days apart since the current calorie target was set. */
function weightTrend(sessions: SessionRecord[], since?: string): Progress['weightTrend'] {
  const from = since ? Date.parse(since) : -Infinity;
  const pts = sessions.filter((s) => s.bmi > 0 && Date.parse(s.timestamp) >= from);
  if (pts.length < 2) return null;
  const a = pts[0], b = pts[pts.length - 1];
  const days = (Date.parse(b.timestamp) - Date.parse(a.timestamp)) / DAY;
  if (days < 14) return null;
  return { weeklyPct: ((b.bmi / a.bmi - 1) * 100) / (days / 7), days: Math.round(days) };
}
