/*
 * Athletic Assistant XR — Shared Coach Types
 */

import type { Progress } from './analysis.ts';
import type { Body, DAYS, Plan, Profile, ProposalDraft, ProposalResult } from './plan.ts';

export interface Proposal extends ProposalDraft { id: string }

export interface ChatMessage {
  role: 'user' | 'coach';
  text: string;
  at: string;
}

/** Everything saved for one athlete in logs/coach_state.json. */
export interface CoachState {
  profile: Profile;
  plan: Plan;
  /** When the current calorie target was set; weight trends count from here. */
  dietSince: string;
  messages: ChatMessage[];
  pending: Proposal | null;
  history: { at: string; changes: string[]; profile: Profile; plan: Plan; dietSince: string }[];
}

export interface CoachContext {
  userName: string;
  today: (typeof DAYS)[number];
  state: CoachState;
  body: Body | null;
  /** True when a BMI/BMR session was logged after the calorie target was set. */
  bodyIsNewer: boolean;
  progress: Progress;
  propose: (change: unknown) => ProposalResult;
}

export interface CoachReply { text: string; draft?: ProposalDraft }

export type CoachMode = 'claude' | 'local';

/** What the browser gets. */
export interface CoachView {
  userName: string;
  users: string[];
  mode: CoachMode;
  today: string;
  profile: Profile;
  plan: Plan;
  messages: ChatMessage[];
  pending: { id: string; changes: string[] } | null;
  canUndo: boolean;
}

/** One line of the streamed chat response. */
export type ChatEvent =
  | { type: 'text'; text: string }
  | { type: 'status'; text: string }
  | { type: 'reset' }
  | { type: 'done'; view: CoachView; notice?: string }
  | { type: 'error'; text: string };
