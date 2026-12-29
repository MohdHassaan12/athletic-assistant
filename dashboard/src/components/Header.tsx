/*
 * Athletic Assistant XR — Header Component
 */

import Link from 'next/link';
import { Activity, LayoutDashboard, MessageCircle, ScanLine } from 'lucide-react';

type Page = 'dashboard' | 'workout' | 'coach';

export default function Header({ count, active = 'dashboard' }: { count: number; active?: Page }) {
  const link = (page: Page) => ({
    color: active === page ? 'var(--accent-cyan)' : 'inherit',
    opacity: active === page ? 1 : 0.6,
    display: 'flex',
    alignItems: 'center',
    gap: '0.5rem',
    textDecoration: 'none',
  });

  return (
    <header className="glass-card" style={{ marginBottom: '2rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderRadius: '1rem', flexWrap: 'wrap', gap: '1rem' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
        <div className="pulse-glow" style={{ background: 'var(--accent-cyan)', padding: '0.5rem', borderRadius: '50%' }}>
          <Activity size={24} color="#000" />
        </div>
        <div>
          <h1 style={{ fontSize: '1.5rem', margin: 0 }}>Command Center XR</h1>
          <p style={{ fontSize: '0.8rem', opacity: 0.6 }}>Fitness Automation System • {count} Sessions Recorded</p>
        </div>
      </div>

      <nav style={{ display: 'flex', gap: '1rem 2rem', flexWrap: 'wrap' }}>
        <Link href="/" style={link('dashboard')}>
          <LayoutDashboard size={20} />
          <span>Dashboard</span>
        </Link>
        <Link href="/workout" style={link('workout')}>
          <ScanLine size={20} />
          <span>AI Form Coach</span>
        </Link>
        <Link href="/coach" style={link('coach')}>
          <MessageCircle size={20} />
          <span>AI Chat Coach</span>
        </Link>
      </nav>
    </header>
  );
}
