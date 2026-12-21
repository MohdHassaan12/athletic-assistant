/*
 * Athletic Assistant XR — Vision Workout Log
 * Reads and appends logs/workout_sessions.log, the CSV written by the
 * AI form coach and read by both this dashboard and the C engine.
 *
 * Columns:
 *   timestamp,user_name,exercise,reps,partial_reps,form_score,
 *   duration_s,calories,top_issue
 */

import fs from 'fs';
import path from 'path';
import { WorkoutRecord } from '@/types';

export const WORKOUT_LOG_PATH = path.resolve(process.cwd(), '../logs/workout_sessions.log');
const HEADER = 'timestamp,user_name,exercise,reps,partial_reps,form_score,duration_s,calories,top_issue';

export const EXERCISE_IDS = ['squat', 'pushup', 'curl'] as const;

/** Make text CSV-safe: commas become semicolons, newlines become spaces. */
function clean(s: string, max = 80): string {
  return s.replace(/,/g, ';').replace(/\s+/g, ' ').trim().slice(0, max);
}

function localTimestamp(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

export function getWorkouts(): WorkoutRecord[] {
  try {
    if (!fs.existsSync(WORKOUT_LOG_PATH)) return [];
    const lines = fs.readFileSync(WORKOUT_LOG_PATH, 'utf-8').trim().split('\n').slice(1);
    return lines
      .filter((l) => l.trim().length > 0)
      .map((line) => {
        const [timestamp, userName, exercise, reps, partialReps, formScore, durationSec, calories, topIssue] =
          line.split(',');
        return {
          timestamp,
          userName,
          exercise,
          reps: parseInt(reps, 10) || 0,
          partialReps: parseInt(partialReps, 10) || 0,
          formScore: parseFloat(formScore) || 0,
          durationSec: parseFloat(durationSec) || 0,
          calories: parseFloat(calories) || 0,
          topIssue: (topIssue ?? '').trim() || 'None',
        };
      });
  } catch (error) {
    console.error('Error reading workout log:', error);
    return [];
  }
}

export type NewWorkout = Omit<WorkoutRecord, 'timestamp'>;

/** Validate untrusted JSON from the browser; returns null if invalid. */
export function parseWorkout(body: unknown): NewWorkout | null {
  if (!body || typeof body !== 'object') return null;
  const b = body as Record<string, unknown>;
  const num = (v: unknown, min: number, max: number) =>
    typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? v : null;

  const exercise = typeof b.exercise === 'string' && (EXERCISE_IDS as readonly string[]).includes(b.exercise)
    ? b.exercise : null;
  const reps = num(b.reps, 0, 10000);
  const partialReps = num(b.partialReps, 0, 10000);
  const formScore = num(b.formScore, 0, 100);
  const durationSec = num(b.durationSec, 0, 24 * 3600);
  const calories = num(b.calories, 0, 100000);
  if (!exercise || reps === null || partialReps === null || formScore === null || durationSec === null || calories === null)
    return null;

  return {
    userName: clean(typeof b.userName === 'string' && b.userName ? b.userName : 'Athlete', 49),
    exercise,
    reps: Math.round(reps),
    partialReps: Math.round(partialReps),
    formScore: Math.round(formScore),
    durationSec: Math.round(durationSec),
    calories: Math.round(calories * 10) / 10,
    topIssue: clean(typeof b.topIssue === 'string' ? b.topIssue : 'None') || 'None',
  };
}

export function appendWorkout(w: NewWorkout): WorkoutRecord {
  fs.mkdirSync(path.dirname(WORKOUT_LOG_PATH), { recursive: true });
  if (!fs.existsSync(WORKOUT_LOG_PATH)) fs.writeFileSync(WORKOUT_LOG_PATH, HEADER + '\n');
  const rec: WorkoutRecord = { timestamp: localTimestamp(), ...w };
  const line = [rec.timestamp, rec.userName, rec.exercise, rec.reps, rec.partialReps, rec.formScore,
    rec.durationSec, rec.calories, rec.topIssue].join(',');
  fs.appendFileSync(WORKOUT_LOG_PATH, line + '\n');
  return rec;
}
