/*
 * Athletic Assistant XR — AI Chat Coach page
 */

import CoachChat from '@/components/CoachChat';
import Header from '@/components/Header';
import { loadContext, toView } from '@/lib/coach/store';
import { getFitnessData } from '@/lib/data-fetcher';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'AI Chat Coach — Athletic Assistant XR',
};

export default async function CoachPage() {
  const [sessions, ctx] = await Promise.all([getFitnessData(), loadContext()]);
  return (
    <div className="dashboard-container">
      <main className="main-content">
        <Header count={sessions.length} active="coach" />
        <CoachChat initial={toView(ctx)} />
      </main>
    </div>
  );
}
