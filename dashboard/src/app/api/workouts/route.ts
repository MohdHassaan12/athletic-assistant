/*
 * Athletic Assistant XR — Workout API
 * GET  /api/workouts  → all vision workouts from logs/workout_sessions.log
 * POST /api/workouts  → append one workout (sent by the AI form coach)
 */

import { NextResponse } from 'next/server';
import { appendWorkout, getWorkouts, parseWorkout } from '@/lib/workouts';

export const dynamic = 'force-dynamic';

export async function GET() {
  return NextResponse.json(getWorkouts());
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }
  const workout = parseWorkout(body);
  if (!workout) return NextResponse.json({ error: 'Invalid workout data' }, { status: 400 });
  try {
    return NextResponse.json(appendWorkout(workout), { status: 201 });
  } catch (error) {
    console.error('Failed to save workout:', error);
    return NextResponse.json({ error: 'Could not write workout log' }, { status: 500 });
  }
}
