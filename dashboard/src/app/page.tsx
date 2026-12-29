/*
 * Athletic Assistant XR — Command Center
 * Main Dashboard Entry Point
 */

import { getFitnessData } from '@/lib/data-fetcher';
import StatsGrid from '@/components/StatsGrid';
import ChartsSection from '@/components/ChartsSection';
import HistoryTable from '@/components/HistoryTable';
import Header from '@/components/Header';
import WorkoutSection from '@/components/WorkoutSection';
import { getWorkouts } from '@/lib/workouts';

/* Read the log files on every request so new sessions show up immediately. */
export const dynamic = 'force-dynamic';

export default async function DashboardPage() {
  const data = await getFitnessData();
  const workouts = getWorkouts();

  return (
    <div className="dashboard-container">
      <main className="main-content">
        <Header count={data.length} active="dashboard" />
        
        {data.length > 0 ? (
          <>
            <StatsGrid data={data} />
            <WorkoutSection workouts={workouts} />
            <ChartsSection data={data} />
            <HistoryTable data={data} />
          </>
        ) : (
          <div className="glass-card" style={{ textAlign: 'center', marginTop: '4rem' }}>
            <h2 className="accent-text-cyan">No Session Data Detected</h2>
            <p style={{ marginTop: '1rem', opacity: 0.7 }}>
              Run your C fitness application to generate logs/fitness_sessions.log.
            </p>
          </div>
        )}
        {data.length === 0 && <div style={{ marginTop: '2rem' }}><WorkoutSection workouts={workouts} /></div>}
      </main>
    </div>
  );
}
