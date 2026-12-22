/*
 * Athletic Assistant XR — Coach Storage (server only)
 * Reads the CSV logs and keeps the coach's plan, chat and undo history in
 * logs/coach_state.json. Also writes logs/coach_plan.txt for the C app.
 */

import { randomUUID } from 'crypto';
import fs from 'fs';
import path from 'path';
import { getFitnessData } from '../data-fetcher';
import { getWorkouts } from '../workouts';
import { analyse } from './analysis.ts';
import { claudeEnabled } from './claudeCoach.ts';
import { basePlan, DAYS, defaultProfile, planText, proposeChange, type ProposalDraft } from './plan.ts';
import type { CoachContext, CoachState, CoachView } from './context.ts';

const LOG_DIR = path.resolve(process.cwd(), '../logs');
const STATE_PATH = path.join(LOG_DIR, 'coach_state.json');
const PLAN_PATH = path.join(LOG_DIR, 'coach_plan.txt');
const MAX_MESSAGES = 60, MAX_HISTORY = 20;

const key = (name: string) => name.trim().toLowerCase();

function readAll(): Record<string, CoachState> {
  if (!fs.existsSync(STATE_PATH)) return {};
  try {
    return JSON.parse(fs.readFileSync(STATE_PATH, 'utf-8'));
  } catch (error) {
    /* Keep the damaged file so nothing is lost, and start fresh. */
    console.error('Coach state is unreadable, moving it aside:', error);
    fs.renameSync(STATE_PATH, `${STATE_PATH}.damaged-${Date.now()}`);
    return {};
  }
}

function writeAtomic(file: string, text: string) {
  fs.mkdirSync(LOG_DIR, { recursive: true });
  fs.writeFileSync(`${file}.tmp`, text);
  fs.renameSync(`${file}.tmp`, file);
}

function save(userName: string, state: CoachState) {
  const all = readAll();
  all[key(userName)] = {
    ...state,
    messages: state.messages.slice(-MAX_MESSAGES),
    history: state.history.slice(-MAX_HISTORY),
  };
  writeAtomic(STATE_PATH, JSON.stringify(all, null, 2));
}

/** Load one athlete's data. With no name, picks whoever has the newest log entry. */
export async function loadContext(requested?: string | null, now = new Date()): Promise<CoachContext & { users: string[] }> {
  const allSessions = await getFitnessData();
  const allWorkouts = getWorkouts();
  const newest = [...allSessions, ...allWorkouts]
    .filter((r) => r.userName && r.timestamp)
    .sort((a, b) => b.timestamp.localeCompare(a.timestamp));
  const users = Array.from(new Map(newest.map((r) => [key(r.userName), r.userName] as const).reverse()).values()).reverse();
  const userName = users.find((u) => requested && key(u) === key(requested)) ?? users[0] ?? 'Athlete';

  const sessions = allSessions.filter((s) => key(s.userName) === key(userName) && s.bmi > 0 && s.bmr > 0);
  const workouts = allWorkouts.filter((w) => key(w.userName) === key(userName));
  const latest = sessions[sessions.length - 1];
  const body = latest ? { bmi: latest.bmi, bmr: latest.bmr } : null;

  const saved = readAll()[key(userName)];
  const progress = analyse(workouts, sessions, now, saved?.dietSince ?? sessions[0]?.timestamp);
  let state = saved;
  if (!state) {
    const profile = defaultProfile(body);
    state = {
      profile, plan: basePlan(profile, body, progress),
      dietSince: sessions[0]?.timestamp ?? now.toISOString(), messages: [], pending: null, history: [],
    };
  } else if (!state.plan.diet && body) {
    state.plan.diet = basePlan(state.profile, body, progress).diet;
    state.dietSince = latest.timestamp;
  }

  return {
    userName, users, state, body, progress,
    today: DAYS[(now.getDay() + 6) % 7],
    bodyIsNewer: Boolean(saved && latest && Date.parse(latest.timestamp) > Date.parse(state.dietSince)),
    propose: (change) => proposeChange(state, change, body, progress),
  };
}

export function toView(ctx: CoachContext & { users: string[] }): CoachView {
  const { profile, plan, messages, pending, history } = ctx.state;
  return {
    userName: ctx.userName, users: ctx.users, today: ctx.today, mode: claudeEnabled() ? 'claude' : 'local',
    profile, plan, messages,
    pending: pending && { id: pending.id, changes: pending.changes },
    canUndo: history.length > 0,
  };
}

export async function saveExchange(userName: string, question: string, answer: string, draft?: ProposalDraft) {
  const ctx = await loadContext(userName);
  const at = new Date().toISOString();
  ctx.state.messages.push({ role: 'user', text: question, at }, { role: 'coach', text: answer, at });
  if (draft) ctx.state.pending = { id: randomUUID(), ...draft };
  save(ctx.userName, ctx.state);
  return toView(ctx);
}

export type CoachAction = 'apply' | 'dismiss' | 'undo' | 'clear';

/** Returns null when the action no longer applies, e.g. the proposal was replaced. */
export async function runAction(userName: string, action: CoachAction, proposalId?: string): Promise<CoachView | null> {
  const ctx = await loadContext(userName);
  const s = ctx.state;
  const at = new Date().toISOString();

  if (action === 'apply' || action === 'dismiss') {
    if (!s.pending || s.pending.id !== proposalId) return null;
    if (action === 'apply') {
      const { profile, plan, changes } = s.pending;
      s.history.push({ at, changes, profile: s.profile, plan: s.plan, dietSince: s.dietSince });
      if (plan.diet?.kcal !== s.plan.diet?.kcal) s.dietSince = at;
      s.profile = profile;
      s.plan = plan;
    }
    s.messages.push({ role: 'coach', text: action === 'apply' ? 'Done. Your plan is updated.' : 'No problem. I left your plan as it was.', at });
    s.pending = null;
  } else if (action === 'undo') {
    const prev = s.history.pop();
    if (!prev) return null;
    s.profile = prev.profile;
    s.plan = prev.plan;
    s.dietSince = prev.dietSince;
    s.pending = null;
    s.messages.push({ role: 'coach', text: 'I put your previous plan back.', at });
  } else {
    s.messages = [];
    s.pending = null;
  }

  save(ctx.userName, s);
  if (action === 'apply' || action === 'undo')
    writeAtomic(PLAN_PATH, `Plan for ${ctx.userName}\n${planText(s.profile, s.plan)}\n`);
  return toView(ctx);
}
