/*
 * Athletic Assistant XR — Pose Coach Engine
 * ─────────────────────────────────────────────────────────────────
 * Pure TypeScript (no browser APIs) so it can be unit-tested in Node.
 *
 * Input : 33 body landmarks per video frame, as produced by the
 *         MediaPipe Pose Landmarker deep-learning model.
 * Output: rep counts, partial reps, per-rep form scores and live
 *         coaching cues for squats, push-ups and bicep curls.
 *
 * How a rep is detected (same shape for every exercise):
 *   1. The tracked joint angle (knee or elbow) starts "open".
 *   2. It drops below `enterAngle`  → the rep has started.
 *   3. We record the smallest angle reached (the rep's depth) and any
 *      form problems seen along the way.
 *   4. It rises above `exitAngle`   → the rep is finished.
 *      Depth ≤ `targetAngle` counts as a full rep, otherwise partial.
 * Hysteresis between enter/exit stops camera jitter from double counting.
 */

/* ── MediaPipe Pose landmark indices (33-point BlazePose topology) ── */
export const LM = {
  NOSE: 0,
  L_SHOULDER: 11, R_SHOULDER: 12,
  L_ELBOW: 13,    R_ELBOW: 14,
  L_WRIST: 15,    R_WRIST: 16,
  L_HIP: 23,      R_HIP: 24,
  L_KNEE: 25,     R_KNEE: 26,
  L_ANKLE: 27,    R_ANKLE: 28,
} as const;

export interface Landmark {
  x: number;            /* 0–1, fraction of frame width  */
  y: number;            /* 0–1, fraction of frame height */
  z?: number;
  visibility?: number;  /* 0–1 confidence the point is visible */
}

export type ExerciseId = 'squat' | 'pushup' | 'curl';

export interface Point { x: number; y: number }

/* ── Geometry helpers ──────────────────────────────────────────── */

/** Convert a normalised landmark into an aspect-correct 2-D point. */
function pt(l: Landmark, aspect: number): Point {
  return { x: l.x * aspect, y: l.y };
}

/** Interior angle ABC in degrees (0–180), with B as the vertex. */
export function jointAngle(a: Landmark, b: Landmark, c: Landmark, aspect = 1): number {
  const A = pt(a, aspect), B = pt(b, aspect), C = pt(c, aspect);
  const v1x = A.x - B.x, v1y = A.y - B.y;
  const v2x = C.x - B.x, v2y = C.y - B.y;
  const dot = v1x * v2x + v1y * v2y;
  const mag = Math.hypot(v1x, v1y) * Math.hypot(v2x, v2y);
  if (mag === 0) return 180;
  const cos = Math.min(1, Math.max(-1, dot / mag));
  return (Math.acos(cos) * 180) / Math.PI;
}

/** Angle (deg, 0–180) between the segment from→to and straight down. */
export function angleFromVerticalDown(from: Landmark, to: Landmark, aspect = 1): number {
  const dx = (to.x - from.x) * aspect;
  const dy = to.y - from.y;               /* image y grows downward */
  const mag = Math.hypot(dx, dy);
  if (mag === 0) return 0;
  return (Math.acos(Math.min(1, Math.max(-1, dy / mag))) * 180) / Math.PI;
}

/** Angle (deg, 0–90) between a segment and the horizontal. */
export function angleFromHorizontal(a: Landmark, b: Landmark, aspect = 1): number {
  const dx = Math.abs((b.x - a.x) * aspect);
  const dy = Math.abs(b.y - a.y);
  return (Math.atan2(dy, dx) * 180) / Math.PI;
}

const vis = (l?: Landmark) => (l?.visibility ?? 1);

/* ── Exercise definitions ──────────────────────────────────────── */

type Side = 'left' | 'right';

interface SideIdx {
  shoulder: number; elbow: number; wrist: number;
  hip: number; knee: number; ankle: number;
}

const SIDES: Record<Side, SideIdx> = {
  left:  { shoulder: LM.L_SHOULDER, elbow: LM.L_ELBOW, wrist: LM.L_WRIST, hip: LM.L_HIP, knee: LM.L_KNEE, ankle: LM.L_ANKLE },
  right: { shoulder: LM.R_SHOULDER, elbow: LM.R_ELBOW, wrist: LM.R_WRIST, hip: LM.R_HIP, knee: LM.R_KNEE, ankle: LM.R_ANKLE },
};

export interface FormCheck {
  id: string;
  message: string;          /* spoken / shown coaching cue */
}

export interface ExerciseDef {
  id: ExerciseId;
  name: string;
  /** landmark triple (per side) whose angle drives the rep counter */
  joint: (s: SideIdx) => [number, number, number];
  enterAngle: number;       /* rep starts when angle drops below this */
  exitAngle: number;        /* rep ends when angle rises above this   */
  targetAngle: number;      /* depth needed for a full rep            */
  partialCue: string;
  /** approximate MET value used for the calorie estimate */
  met: number;
  setupHint: string;
  /** returns a blocking message if the body isn't in position, else null */
  position: (lm: Landmark[], s: SideIdx, aspect: number) => string | null;
  /** returns form problems visible in this frame */
  checks: (lm: Landmark[], s: SideIdx, aspect: number) => FormCheck[];
}

export const EXERCISES: Record<ExerciseId, ExerciseDef> = {
  squat: {
    id: 'squat',
    name: 'Squat',
    joint: (s) => [s.hip, s.knee, s.ankle],
    enterAngle: 150,
    exitAngle: 162,
    targetAngle: 100,
    partialCue: 'Go lower to get your thighs parallel',
    met: 5.0,
    setupHint: 'Stand side-on (or at a slight angle) to the camera with your whole body in view.',
    position: (lm, s) => {
      /* standing / squatting: hips must be above ankles */
      if (lm[s.hip].y > lm[s.ankle].y - 0.05) return 'Stand up so your full body is in view';
      return null;
    },
    checks: (lm, s, aspect) => {
      const out: FormCheck[] = [];
      /* torso lean: shoulder relative to hip, measured from vertical-up */
      const lean = 180 - angleFromVerticalDown(lm[s.hip], lm[s.shoulder], aspect);
      if (lean > 50) out.push({ id: 'chest', message: 'Keep your chest up' });
      return out;
    },
  },

  pushup: {
    id: 'pushup',
    name: 'Push-up',
    joint: (s) => [s.shoulder, s.elbow, s.wrist],
    enterAngle: 140,
    exitAngle: 155,
    targetAngle: 95,
    partialCue: 'Lower your chest closer to the floor',
    met: 8.0,
    setupHint: 'Place the camera at floor level, side-on, so your body is a horizontal line.',
    position: (lm, s, aspect) => {
      /* body should be roughly horizontal (shoulder→ankle) */
      if (angleFromHorizontal(lm[s.shoulder], lm[s.ankle], aspect) > 40)
        return 'Get into a push-up position, side-on to the camera';
      return null;
    },
    checks: (lm, s, aspect) => {
      const out: FormCheck[] = [];
      const line = jointAngle(lm[s.shoulder], lm[s.hip], lm[s.ankle], aspect);
      if (line < 155) out.push({ id: 'hips', message: 'Keep your hips in line with your body' });
      return out;
    },
  },

  curl: {
    id: 'curl',
    name: 'Bicep Curl',
    joint: (s) => [s.shoulder, s.elbow, s.wrist],
    enterAngle: 130,
    exitAngle: 145,
    targetAngle: 60,
    partialCue: 'Curl all the way up',
    met: 3.5,
    setupHint: 'Stand side-on to the camera with your working arm closest to it.',
    position: (lm, s) => {
      if (lm[s.hip].y < lm[s.shoulder].y) return 'Stand upright';
      return null;
    },
    checks: (lm, s, aspect) => {
      const out: FormCheck[] = [];
      /* upper arm should hang close to vertical */
      const drift = angleFromVerticalDown(lm[s.shoulder], lm[s.elbow], aspect);
      if (drift > 35) out.push({ id: 'elbow', message: 'Keep your elbow pinned to your side' });
      /* torso should not swing back */
      const lean = 180 - angleFromVerticalDown(lm[s.hip], lm[s.shoulder], aspect);
      if (lean > 20) out.push({ id: 'swing', message: "Don't swing your body" });
      return out;
    },
  },
};

/* ── Live coach state machine ──────────────────────────────────── */

export type Phase = 'idle' | 'ready' | 'inRep';

export interface CoachEvent {
  kind: 'rep' | 'partial' | 'cue';
  message: string;
  repScore?: number;
}

export interface FrameResult {
  phase: Phase;
  angle: number | null;          /* smoothed tracked angle */
  side: Side | null;
  jointIndex: number | null;     /* landmark index of the angle's vertex */
  /** 0 = standing/extended, 1 = reached target depth */
  depthProgress: number;
  blocker: string | null;        /* setup message when not trackable */
  activeIssues: FormCheck[];
  events: CoachEvent[];
}

export interface RepRecord {
  full: boolean;
  depth: number;
  score: number;
  issues: string[];
  durationMs: number;
}

export interface WorkoutSummary {
  exercise: ExerciseId;
  reps: number;
  partialReps: number;
  formScore: number;             /* 0–100, mean of all reps */
  durationSec: number;
  calories: number;
  topIssue: string;
}

export const MIN_VISIBILITY = 0.5;
const SMOOTHING = 0.45;          /* EMA factor: higher = more responsive */
const FAST_REP_MS = 900;

export class PoseCoach {
  readonly def: ExerciseDef;
  private smoothed: number | null = null;
  private phase: Phase = 'idle';
  private repStart = 0;
  private repMin = 180;
  private repIssues = new Map<string, string>();
  readonly reps: RepRecord[] = [];
  private startedAt: number | null = null;
  private lastAt = 0;

  constructor(exercise: ExerciseId) {
    this.def = EXERCISES[exercise];
  }

  get fullReps() { return this.reps.filter((r) => r.full).length; }
  get partialReps() { return this.reps.filter((r) => !r.full).length; }

  /** Pick the body side the camera sees best for this exercise. */
  private pickSide(lm: Landmark[]): { side: Side; score: number } {
    const score = (s: Side) => {
      const [a, b, c] = this.def.joint(SIDES[s]);
      return Math.min(vis(lm[a]), vis(lm[b]), vis(lm[c]));
    };
    const l = score('left'), r = score('right');
    return l >= r ? { side: 'left', score: l } : { side: 'right', score: r };
  }

  /** Feed one frame of landmarks. `t` is a timestamp in milliseconds. */
  update(lm: Landmark[] | null | undefined, t: number, aspect = 1): FrameResult {
    const empty: FrameResult = {
      phase: this.phase, angle: this.smoothed, side: null, jointIndex: null,
      depthProgress: 0, blocker: null, activeIssues: [], events: [],
    };
    if (this.startedAt === null) this.startedAt = t;
    this.lastAt = t;

    if (!lm || lm.length < 33) {
      return { ...empty, blocker: 'No person detected — step into the frame' };
    }

    const { side, score } = this.pickSide(lm);
    if (score < MIN_VISIBILITY) {
      return { ...empty, blocker: 'Step back so your whole body is visible' };
    }
    const s = SIDES[side];
    const [a, b, c] = this.def.joint(s);

    const blocker = this.def.position(lm, s, aspect);
    if (blocker && this.phase !== 'inRep') {
      this.phase = 'idle';
      return { ...empty, side, jointIndex: b, blocker };
    }

    const raw = jointAngle(lm[a], lm[b], lm[c], aspect);
    this.smoothed = this.smoothed === null ? raw : this.smoothed + SMOOTHING * (raw - this.smoothed);
    const angle = this.smoothed;
    const issues = this.def.checks(lm, s, aspect);
    const events: CoachEvent[] = [];

    if (this.phase === 'idle') {
      /* wait until the user is in the start position */
      if (angle > this.def.exitAngle) this.phase = 'ready';
    } else if (this.phase === 'ready') {
      if (angle < this.def.enterAngle) {
        this.phase = 'inRep';
        this.repStart = t;
        this.repMin = angle;
        this.repIssues.clear();
      }
    } else if (this.phase === 'inRep') {
      this.repMin = Math.min(this.repMin, angle);
      for (const i of issues) this.repIssues.set(i.id, i.message);
      if (angle > this.def.exitAngle) {
        events.push(...this.finishRep(t));
        this.phase = 'ready';
      }
    }

    const span = this.def.exitAngle - this.def.targetAngle;
    const depthProgress = Math.min(1, Math.max(0, (this.def.exitAngle - angle) / span));

    return {
      phase: this.phase, angle, side, jointIndex: b, depthProgress,
      blocker: null, activeIssues: issues, events,
    };
  }

  private finishRep(t: number): CoachEvent[] {
    const durationMs = t - this.repStart;
    const full = this.repMin <= this.def.targetAngle;
    const issues = Array.from(this.repIssues.values());
    if (durationMs < FAST_REP_MS) issues.push('Slow down and control the movement');

    let score = 100 - 20 * this.repIssues.size - (durationMs < FAST_REP_MS ? 10 : 0);
    if (!full) score = Math.min(score, 60);
    score = Math.max(0, Math.min(100, Math.round(score)));

    this.reps.push({ full, depth: Math.round(this.repMin), score, issues, durationMs });

    const events: CoachEvent[] = [];
    if (full) events.push({ kind: 'rep', message: String(this.fullReps), repScore: score });
    else events.push({ kind: 'partial', message: this.def.partialCue, repScore: score });
    if (issues.length) events.push({ kind: 'cue', message: issues[0] });
    return events;
  }

  /** Summarise the workout. `weightKg` drives the calorie estimate. */
  summary(weightKg: number): WorkoutSummary {
    const durationSec = this.startedAt === null ? 0 : Math.max(0, (this.lastAt - this.startedAt) / 1000);
    const formScore = this.reps.length
      ? Math.round(this.reps.reduce((acc, r) => acc + r.score, 0) / this.reps.length)
      : 0;

    /* most frequent issue across reps */
    const counts = new Map<string, number>();
    for (const r of this.reps) {
      for (const i of r.issues) counts.set(i, (counts.get(i) ?? 0) + 1);
      if (!r.full) counts.set(this.def.partialCue, (counts.get(this.def.partialCue) ?? 0) + 1);
    }
    let topIssue = 'None';
    let best = 0;
    counts.forEach((n, msg) => { if (n > best) { best = n; topIssue = msg; } });

    /* kcal ≈ MET × body mass (kg) × time (h) — a rough estimate */
    const calories = Math.round(this.def.met * weightKg * (durationSec / 3600) * 10) / 10;

    return {
      exercise: this.def.id,
      reps: this.fullReps,
      partialReps: this.partialReps,
      formScore,
      durationSec: Math.round(durationSec),
      calories,
      topIssue,
    };
  }
}
