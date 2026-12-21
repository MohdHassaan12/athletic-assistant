/*
 * Athletic Assistant XR — AI Workout Progress Section
 * Shows workouts recorded by the computer-vision form coach.
 */
'use client';

import Link from 'next/link';
import { WorkoutRecord } from '@/types';
import { Dumbbell, Flame, Gauge, ScanLine } from 'lucide-react';
import { ResponsiveContainer, ComposedChart, Bar, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend } from 'recharts';

const NAMES: Record<string, string> = { squat: 'Squat', pushup: 'Push-up', curl: 'Bicep Curl' };

export default function WorkoutSection({ workouts }: { workouts: WorkoutRecord[] }) {
  if (workouts.length === 0) {
    return (
      <div className="glass-card cta-card">
        <div>
          <h3 style={{ background: 'none', WebkitTextFillColor: '#fff' }}>AI Form Coach</h3>
          <p style={{ opacity: 0.7, marginTop: '0.5rem' }}>
            Use your webcam to count reps and get real-time form feedback from a pose-estimation model.
            Your workouts will show up here.
          </p>
        </div>
        <Link href="/workout" className="btn btn-primary"><ScanLine size={18} /> Start an AI workout</Link>
      </div>
    );
  }

  const totalReps = workouts.reduce((a, w) => a + w.reps, 0);
  const totalKcal = workouts.reduce((a, w) => a + w.calories, 0);
  const weighted = workouts.reduce((a, w) => a + w.formScore * (w.reps + w.partialReps), 0);
  const allReps = workouts.reduce((a, w) => a + w.reps + w.partialReps, 0);
  const avgForm = allReps ? weighted / allReps : 0;
  const last = workouts[workouts.length - 1];

  const chart = workouts.slice(-12).map((w) => ({
    name: `${w.timestamp.slice(5, 10)} ${NAMES[w.exercise] ?? w.exercise}`,
    reps: w.reps,
    partial: w.partialReps,
    form: w.formScore,
  }));

  const stats = [
    { label: 'AI Workouts', value: workouts.length, unit: 'sets tracked', icon: <ScanLine size={24} />, color: 'var(--accent-cyan)' },
    { label: 'Total Reps', value: totalReps, unit: 'full-depth reps', icon: <Dumbbell size={24} />, color: 'var(--accent-green)' },
    { label: 'Avg Form Score', value: avgForm.toFixed(0), unit: 'out of 100', icon: <Gauge size={24} />, color: 'var(--accent-yellow)' },
    { label: 'Est. Calories', value: totalKcal.toFixed(0), unit: 'kcal (approx.)', icon: <Flame size={24} />, color: 'var(--accent-red)' },
  ];

  return (
    <section style={{ marginBottom: '2rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', margin: '0 0 1rem' }}>
        <h2 style={{ fontSize: '1.4rem' }}>AI Form Coach Progress</h2>
        <Link href="/workout" className="btn btn-primary"><ScanLine size={18} /> New AI workout</Link>
      </div>

      <div className="stats-grid">
        {stats.map((s) => (
          <div key={s.label} className="glass-card" style={{ display: 'flex', gap: '1rem', alignItems: 'center' }}>
            <div style={{ color: s.color, background: 'rgba(255,255,255,0.06)', padding: '1rem', borderRadius: '1rem' }}>{s.icon}</div>
            <div>
              <p style={{ fontSize: '0.8rem', opacity: 0.6 }}>{s.label}</p>
              <h2 style={{ fontSize: '1.8rem', margin: 0, color: s.color, WebkitTextFillColor: s.color }}>{s.value}</h2>
              <p style={{ fontSize: '0.7rem', opacity: 0.4 }}>{s.unit}</p>
            </div>
          </div>
        ))}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(420px, 1fr))', gap: '2rem' }}>
        <div className="glass-card">
          <h3 style={{ marginBottom: '1.5rem', background: 'none', WebkitTextFillColor: '#fff' }}>Reps &amp; Form Score per Set</h3>
          <div style={{ height: 300 }}>
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={chart}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(255,255,255,0.05)" />
                <XAxis dataKey="name" stroke="#666" fontSize={11} tickLine={false} axisLine={false} />
                <YAxis yAxisId="reps" stroke="#666" fontSize={12} tickLine={false} axisLine={false} allowDecimals={false} />
                <YAxis yAxisId="form" orientation="right" domain={[0, 100]} stroke="#666" fontSize={12} tickLine={false} axisLine={false} />
                <Tooltip />
                <Legend />
                <Bar yAxisId="reps" dataKey="reps" name="Full reps" stackId="r" fill="var(--accent-green)" radius={[0, 0, 0, 0]} />
                <Bar yAxisId="reps" dataKey="partial" name="Partial reps" stackId="r" fill="rgba(241,196,15,0.7)" radius={[6, 6, 0, 0]} />
                <Line yAxisId="form" type="monotone" dataKey="form" name="Form score" stroke="var(--accent-cyan)" strokeWidth={3} dot />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="glass-card">
          <h3 style={{ marginBottom: '1rem', background: 'none', WebkitTextFillColor: '#fff' }}>Latest Coaching Insight</h3>
          <p style={{ opacity: 0.6, fontSize: '0.85rem' }}>{last.timestamp.replace('T', ' ')} · {NAMES[last.exercise] ?? last.exercise}</p>
          <p style={{ fontSize: '2.4rem', fontWeight: 800, margin: '0.5rem 0' }} className="accent-text-cyan">
            {last.reps} reps · {last.formScore}/100
          </p>
          <p style={{ opacity: 0.85 }}>
            {last.topIssue === 'None'
              ? 'Clean set with no repeated form issues. Try adding reps or slowing the tempo next time.'
              : <>Focus for next set: <b>{last.topIssue}</b>.</>}
          </p>
          <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: '1.5rem', fontSize: '0.85rem' }}>
            <thead>
              <tr style={{ opacity: 0.6, textAlign: 'left' }}>
                <th style={{ padding: '0.4rem' }}>When</th><th>Exercise</th><th>Reps</th><th>Form</th><th>kcal</th>
              </tr>
            </thead>
            <tbody>
              {workouts.slice(-6).reverse().map((w, i) => (
                <tr key={i} style={{ borderTop: '1px solid var(--card-border)' }}>
                  <td style={{ padding: '0.4rem' }}>{w.timestamp.slice(5, 16).replace('T', ' ')}</td>
                  <td>{NAMES[w.exercise] ?? w.exercise}</td>
                  <td>{w.reps}{w.partialReps ? ` (+${w.partialReps})` : ''}</td>
                  <td style={{ color: w.formScore >= 80 ? 'var(--accent-green)' : 'var(--accent-yellow)' }}>{w.formScore}</td>
                  <td>{w.calories}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
