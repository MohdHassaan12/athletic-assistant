/*
 * Athletic Assistant XR — Live AI Workout page
 */

import Header from '@/components/Header';
import LiveWorkout from '@/components/LiveWorkout';
import { getFitnessData } from '@/lib/data-fetcher';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'AI Form Coach — Athletic Assistant XR',
};

export default async function WorkoutPage() {
  const sessions = await getFitnessData();
  const latest = sessions[sessions.length - 1];
  const profile = latest
    ? {
        userName: latest.userName,
        bmi: Number.isFinite(latest.bmi) ? latest.bmi : null,
        targetKcal: Number.isFinite(latest.recommendedCalories) ? latest.recommendedCalories : null,
      }
    : null;

  return (
    <div className="dashboard-container">
      <main className="main-content">
        <Header count={sessions.length} active="workout" />
        <LiveWorkout profile={profile} />
      </main>
    </div>
  );
}
