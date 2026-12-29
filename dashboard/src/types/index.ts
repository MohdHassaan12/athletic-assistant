/*
 * Athletic Assistant XR — Types
 */

export interface SessionRecord {
  timestamp: string;
  userName: string;
  bmi: number;
  bmr: number;
  staminaScore: number;
  recommendedCalories: number;
  xrMode: string;
}

export interface ChartData {
  time: string;
  bmi: number;
  stamina: number;
  bmr: number;
}

export interface UserStats {
  latestBmi: number;
  latestBmr: number;
  averageStamina: number;
  totalSessions: number;
  userName: string;
}

/** One AI form-coach workout, from logs/workout_sessions.log */
export interface WorkoutRecord {
  timestamp: string;
  userName: string;
  exercise: string;      /* squat | pushup | curl */
  reps: number;          /* full-depth reps */
  partialReps: number;   /* reps that missed the target depth */
  formScore: number;     /* 0–100 */
  durationSec: number;
  calories: number;      /* estimated kcal */
  topIssue: string;      /* most frequent coaching cue */
}
