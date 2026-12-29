/*
 * Athletic Assistant XR — AI Chat Coach
 * Chat on the left, the live diet and workout plan on the right. Suggested
 * changes appear as a card and are saved only when the athlete applies them.
 */
'use client';

import { FormEvent, useEffect, useRef, useState } from 'react';
import { Check, Eraser, Send, Undo2, X } from 'lucide-react';
import type { ChatEvent, CoachView } from '@/lib/coach/context';
import { formatFood, formatItem, MEALS, mealTotals } from '@/lib/coach/plan';

const SUGGESTIONS = ['How am I doing?', 'Adjust my plan', 'What should I do today?', 'Give me more protein'];
const GOALS = { lose: 'Fat loss', maintain: 'Maintenance', gain: 'Weight gain' };

export default function CoachChat({ initial }: { initial: CoachView }) {
  const [view, setView] = useState(initial);
  const [input, setInput] = useState('');
  const [asked, setAsked] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [status, setStatus] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const log = useRef<HTMLDivElement>(null);

  useEffect(() => {
    log.current?.scrollTo({ top: log.current.scrollHeight });
  }, [view.messages, view.pending, asked, draft, status]);

  async function ask(text: string) {
    const message = text.trim();
    if (!message || busy) return;
    setBusy(true); setAsked(message); setDraft(''); setStatus('Thinking'); setNotice(''); setInput('');
    let finished = false;
    const handle = (e: ChatEvent) => {
      if (e.type === 'text') { setStatus(''); setDraft((d) => d + e.text); }
      else if (e.type === 'status') setStatus(e.text);
      else if (e.type === 'reset') setDraft('');
      else {
        finished = true;
        if (e.type === 'done') { setView(e.view); setNotice(e.notice ?? ''); }
        else { setNotice(e.text); setInput(message); }
      }
    };
    try {
      const res = await fetch('/api/coach/chat', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ user: view.userName, message }),
      });
      if (!res.ok || !res.body) throw new Error((await res.json().catch(() => null))?.error ?? 'The coach did not respond');
      const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
      let buffer = '';
      for (;;) {
        const { done, value } = await reader.read();
        buffer += value ?? '';
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';
        lines.filter(Boolean).forEach((l) => handle(JSON.parse(l)));
        if (done) break;
      }
      if (!finished) throw new Error('The connection dropped before the answer finished');
    } catch (error) {
      setNotice(`${error instanceof Error ? error.message : 'Something went wrong'}. Your message is back in the box.`);
      setInput(message);
    } finally {
      setBusy(false); setAsked(null); setDraft(''); setStatus('');
    }
  }

  async function act(action: 'apply' | 'dismiss' | 'undo' | 'clear') {
    setBusy(true); setNotice('');
    try {
      const res = await fetch('/api/coach', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ user: view.userName, action, proposalId: view.pending?.id }),
      });
      const data = await res.json();
      if (res.ok) setView(data); else setNotice(data.error);
    } catch {
      setNotice('Could not reach the app. Is the dashboard still running?');
    } finally {
      setBusy(false);
    }
  }

  async function switchUser(name: string) {
    setNotice('');
    const res = await fetch(`/api/coach?user=${encodeURIComponent(name)}`).catch(() => null);
    if (res?.ok) setView(await res.json()); else setNotice('Could not load that athlete.');
  }

  const { plan, profile, pending } = view;
  const totals = plan.diet && mealTotals(plan.diet.meals);
  const limits = [profile.diet !== 'any' && profile.diet, ...profile.avoidAllergens.map((a) => `no ${a}`), ...profile.avoidParts.map((p) => `sore ${p}`)].filter(Boolean);

  return (
    <div className="coach-layout">
      <section className="glass-card coach-chat" aria-label="Chat with your coach">
        <div className="coach-bar">
          <div>
            <h2 className="panel-title" style={{ margin: 0 }}>AI Chat Coach</h2>
            <p className="hint" style={{ margin: 0 }}>
              {view.mode === 'claude'
                ? 'Claude AI is on. Your question, log summary and plan are sent to Anthropic.'
                : 'Built-in mode. Free, and nothing leaves this computer.'}
            </p>
          </div>
          {view.messages.length > 0 && (
            <button className="btn btn-ghost" onClick={() => act('clear')} disabled={busy}><Eraser size={16} /> Clear chat</button>
          )}
        </div>

        <div className="coach-log" ref={log} role="log" aria-live="polite">
          {view.messages.length === 0 && !asked && (
            <p className="bubble coach">
              {`Hi ${view.userName}. I read your logged workouts and can adjust your diet and training plan. Tell me your goal, what you like to eat, or anything that hurts.`}
            </p>
          )}
          {view.messages.map((m, i) => <p key={`${m.at}-${i}`} className={`bubble ${m.role}`}>{m.text}</p>)}
          {asked && <p className="bubble user">{asked}</p>}
          {draft && <p className="bubble coach">{draft}</p>}
          {status && <p className="hint coach-status">{status}…</p>}
          {pending && !asked && (
            <div className="proposal">
              <h3 className="panel-title">Suggested changes (not applied yet)</h3>
              <ul>{pending.changes.map((c) => <li key={c}>{c}</li>)}</ul>
              <div className="btn-row">
                <button className="btn btn-primary" onClick={() => act('apply')} disabled={busy}><Check size={16} /> Apply</button>
                <button className="btn btn-ghost" onClick={() => act('dismiss')} disabled={busy}><X size={16} /> Keep my plan</button>
              </div>
            </div>
          )}
        </div>

        {notice && <p className="coach-notice" role="status">{notice}</p>}
        <div className="coach-chips">
          {SUGGESTIONS.map((s) => <button key={s} className="chip" onClick={() => ask(s)} disabled={busy}>{s}</button>)}
        </div>
        <form className="coach-form" onSubmit={(e: FormEvent) => { e.preventDefault(); ask(input); }}>
          <input value={input} onChange={(e) => setInput(e.target.value)} maxLength={2000}
            placeholder="Ask about your training or meals" aria-label="Message to your coach" />
          <button className="btn btn-primary" disabled={busy || !input.trim()}><Send size={16} /> Send</button>
        </form>
        <p className="hint" style={{ marginBottom: 0 }}>General fitness guidance, not medical advice.</p>
      </section>

      <aside className="workout-panel" aria-label="Your current plan">
        <div className="glass-card">
          <div className="coach-bar">
            <h2 className="panel-title" style={{ margin: 0 }}>Your plan</h2>
            {view.canUndo && <button className="btn btn-ghost" onClick={() => act('undo')} disabled={busy}><Undo2 size={16} /> Undo last change</button>}
          </div>
          {view.users.length > 1 && (
            <label className="field"><span>Athlete</span>
              <select value={view.userName} onChange={(e) => switchUser(e.target.value)} disabled={busy}>
                {view.users.map((u) => <option key={u}>{u}</option>)}
              </select>
            </label>
          )}
          <p>{GOALS[profile.goal]}, {profile.trainingDays} training days a week</p>
          {limits.length > 0 && <p className="hint" style={{ margin: 0 }}>Planned around: {limits.join(', ')}</p>}
        </div>

        <div className="glass-card">
          <h3 className="panel-title">Meals</h3>
          {plan.diet && totals ? (
            <>
              <p><b className="accent-text-cyan">{plan.diet.kcal} kcal</b> target, at least {plan.diet.proteinG} g protein</p>
              <p className="hint">These meals: {totals.kcal} kcal, {totals.protein} g protein, {totals.carbs} g carbs, {totals.fat} g fat</p>
              <dl className="plan-list">
                {MEALS.map((m) => <div key={m}><dt>{m}</dt><dd>{plan.diet!.meals[m].map(formatFood).join(', ')}</dd></div>)}
              </dl>
            </>
          ) : (
            <p className="hint">Run the C app once, enter your profile and choose Save &amp; Quit. Your meals need the BMR it works out.</p>
          )}
        </div>

        <div className="glass-card">
          <h3 className="panel-title">Training week</h3>
          <dl className="plan-list">
            {plan.week.map((d) => (
              <div key={d.day} className={d.day === view.today ? 'today' : undefined}>
                <dt>{d.day}{d.day === view.today ? ' (today)' : ''}</dt>
                <dd>{d.focus}{d.exercises.length > 0 && <small>{d.exercises.map(formatItem).join(', ')}</small>}</dd>
              </div>
            ))}
          </dl>
        </div>
      </aside>
    </div>
  );
}
