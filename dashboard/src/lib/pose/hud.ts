/*
 * Athletic Assistant XR — AR Heads-Up Display renderer
 * ─────────────────────────────────────────────────────────────────
 * Draws the camera frame plus augmented-reality overlays on a canvas:
 *   • colour-coded skeleton (green = good form, amber = form cue)
 *   • live joint-angle arc at the working joint
 *   • rep counter panel anchored to the athlete's head
 *   • depth gauge anchored beside the hips
 *   • corner telemetry panel (BMI, target kcal, kcal burned, timer)
 * Everything is drawn into one canvas so the composite can be
 * recorded as a demo clip with MediaRecorder.
 */

import type { FrameResult, Landmark } from './poseCoach';
import { LM } from './poseCoach';

/* Pairs of landmark indices forming the body skeleton (no face mesh). */
const BONES: [number, number][] = [
  [11, 12], [11, 13], [13, 15], [12, 14], [14, 16],
  [11, 23], [12, 24], [23, 24],
  [23, 25], [25, 27], [24, 26], [26, 28],
  [27, 31], [28, 32], [27, 29], [28, 30],
];

const C = {
  cyan: '#00f2ff',
  green: '#00ff88',
  amber: '#ffb020',
  red: '#ff4d4d',
  idle: 'rgba(255,255,255,0.55)',
  glass: 'rgba(10, 12, 18, 0.62)',
  border: 'rgba(0, 242, 255, 0.45)',
};

export interface HudStats {
  exerciseName: string;
  reps: number;
  partialReps: number;
  lastRepScore: number | null;
  elapsedSec: number;
  caloriesSoFar: number;
  bmi: number | null;
  targetKcal: number | null;
  cue: string | null;            /* latest coaching cue to show */
  cueKind: 'good' | 'warn' | null;
  fps: number;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function panel(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, accent = C.border) {
  ctx.save();
  roundRect(ctx, x, y, w, h, 14);
  ctx.fillStyle = C.glass;
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = accent;
  ctx.shadowColor = accent;
  ctx.shadowBlur = 12;
  ctx.stroke();
  ctx.restore();
}

const fmtTime = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/**
 * Render one frame. Landmarks are in the camera's coordinates; the
 * frame is mirrored (selfie view) so x is flipped when drawing.
 */
export function drawHud(
  ctx: CanvasRenderingContext2D,
  video: CanvasImageSource,
  landmarks: Landmark[] | null,
  frame: FrameResult | null,
  stats: HudStats,
) {
  const W = ctx.canvas.width, H = ctx.canvas.height;
  const s = W / 1100;                        /* scale UI with resolution */
  const P = (l: Landmark) => ({ x: (1 - l.x) * W, y: l.y * H });

  /* 1 ─ mirrored camera frame */
  ctx.save();
  ctx.translate(W, 0);
  ctx.scale(-1, 1);
  ctx.drawImage(video, 0, 0, W, H);
  ctx.restore();

  /* subtle vignette for an XR feel */
  const g = ctx.createRadialGradient(W / 2, H / 2, H * 0.35, W / 2, H / 2, H * 0.85);
  g.addColorStop(0, 'rgba(0,0,0,0)');
  g.addColorStop(1, 'rgba(0,10,20,0.55)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  const tracking = !!(landmarks && frame && !frame.blocker);
  const hasIssue = !!frame && frame.activeIssues.length > 0;
  const boneColor = !tracking ? C.idle : hasIssue ? C.amber : C.green;

  /* 2 ─ skeleton */
  if (landmarks) {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineWidth = 5 * s;
    ctx.strokeStyle = boneColor;
    ctx.shadowColor = boneColor;
    ctx.shadowBlur = 14 * s;
    for (const [a, b] of BONES) {
      const la = landmarks[a], lb = landmarks[b];
      if (!la || !lb || (la.visibility ?? 1) < 0.4 || (lb.visibility ?? 1) < 0.4) continue;
      const pa = P(la), pb = P(lb);
      ctx.beginPath();
      ctx.moveTo(pa.x, pa.y);
      ctx.lineTo(pb.x, pb.y);
      ctx.stroke();
    }
    ctx.shadowBlur = 0;
    for (let i = 11; i <= 32; i++) {
      const l = landmarks[i];
      if (!l || (l.visibility ?? 1) < 0.4) continue;
      const p = P(l);
      ctx.beginPath();
      ctx.arc(p.x, p.y, 5 * s, 0, Math.PI * 2);
      ctx.fillStyle = '#fff';
      ctx.fill();
    }
    ctx.restore();
  }

  /* 3 ─ joint-angle arc at the working joint */
  if (landmarks && frame && frame.jointIndex !== null && frame.angle !== null && tracking) {
    const j = P(landmarks[frame.jointIndex]);
    const r = 46 * s;
    const sweep = (frame.angle / 180) * Math.PI * 2;   /* 180° = full ring */
    ctx.save();
    ctx.lineWidth = 6 * s;
    ctx.strokeStyle = 'rgba(255,255,255,0.15)';
    ctx.beginPath();
    ctx.arc(j.x, j.y, r, -Math.PI / 2, Math.PI * 1.5);
    ctx.stroke();
    ctx.strokeStyle = C.cyan;
    ctx.shadowColor = C.cyan;
    ctx.shadowBlur = 10 * s;
    ctx.beginPath();
    ctx.arc(j.x, j.y, r, -Math.PI / 2, -Math.PI / 2 + sweep);
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#fff';
    ctx.font = `700 ${20 * s}px Inter, system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${Math.round(frame.angle)}°`, j.x, j.y);
    ctx.restore();
  }

  /* 4 ─ rep counter panel floating beside the head */
  if (landmarks && tracking) {
    const nose = landmarks[LM.NOSE];
    const head = P(nose);
    const pw = 170 * s, ph = 104 * s;
    const y = Math.max(10, Math.min(H - ph - 10, head.y - ph - 20 * s));
    /* if the head is near the top edge, push the panel further sideways so it doesn't cover the face */
    const gap = (y === 10 ? 120 : 70) * s;
    let x = head.x + gap;
    if (x + pw > W - 10) x = head.x - gap - pw;
    panel(ctx, x, y, pw, ph);
    ctx.save();
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.font = `600 ${13 * s}px Inter, system-ui, sans-serif`;
    ctx.fillText(stats.exerciseName.toUpperCase(), x + 14 * s, y + 22 * s);
    ctx.fillStyle = C.cyan;
    ctx.font = `800 ${50 * s}px Inter, system-ui, sans-serif`;
    ctx.fillText(String(stats.reps), x + 14 * s, y + 74 * s);
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.font = `500 ${12 * s}px Inter, system-ui, sans-serif`;
    ctx.fillText('REPS', x + 14 * s, y + 92 * s);
    if (stats.lastRepScore !== null) {
      const col = stats.lastRepScore >= 80 ? C.green : stats.lastRepScore >= 60 ? C.amber : C.red;
      ctx.textAlign = 'right';
      ctx.fillStyle = col;
      ctx.font = `800 ${26 * s}px Inter, system-ui, sans-serif`;
      ctx.fillText(String(stats.lastRepScore), x + pw - 14 * s, y + 66 * s);
      ctx.fillStyle = 'rgba(255,255,255,0.7)';
      ctx.font = `500 ${11 * s}px Inter, system-ui, sans-serif`;
      ctx.fillText('FORM', x + pw - 14 * s, y + 84 * s);
    }
    ctx.restore();
  }

  /* 5 ─ depth gauge beside the hips */
  if (landmarks && frame && tracking) {
    const hipL = landmarks[LM.L_HIP], hipR = landmarks[LM.R_HIP];
    const hip = P({ x: (hipL.x + hipR.x) / 2, y: (hipL.y + hipR.y) / 2 });
    const gw = 16 * s, gh = 170 * s;
    let gx = hip.x - 150 * s;
    if (gx < 10) gx = hip.x + 130 * s;
    const gy = Math.max(10, Math.min(H - gh - 10, hip.y - gh / 2));
    ctx.save();
    roundRect(ctx, gx, gy, gw, gh, gw / 2);
    ctx.fillStyle = C.glass;
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = C.border;
    ctx.stroke();
    const fill = frame.depthProgress * gh;
    const col = frame.depthProgress >= 1 ? C.green : C.cyan;
    roundRect(ctx, gx, gy + gh - fill, gw, Math.max(fill, 0.1), gw / 2);
    ctx.fillStyle = col;
    ctx.shadowColor = col;
    ctx.shadowBlur = 12 * s;
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.font = `700 ${12 * s}px Inter, system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(0,0,0,0.6)';
    ctx.strokeText('DEPTH', gx + gw / 2, gy - 8 * s);
    ctx.fillStyle = '#fff';
    ctx.fillText('DEPTH', gx + gw / 2, gy - 8 * s);
    ctx.restore();
  }

  /* 6 ─ corner telemetry panel */
  {
    const pw = 230 * s, ph = 132 * s, x = 16 * s, y = 16 * s;
    panel(ctx, x, y, pw, ph);
    const rows: [string, string][] = [
      ['TIME', fmtTime(stats.elapsedSec)],
      ['KCAL BURNED', stats.caloriesSoFar.toFixed(1)],
      ['BMI', stats.bmi !== null ? stats.bmi.toFixed(1) : '—'],
      ['DAILY TARGET', stats.targetKcal !== null ? `${Math.round(stats.targetKcal)} kcal` : '—'],
      ['PARTIAL REPS', String(stats.partialReps)],
    ];
    ctx.save();
    ctx.font = `500 ${12 * s}px Inter, system-ui, sans-serif`;
    rows.forEach(([k, v], i) => {
      const ry = y + 26 * s + i * 22 * s;
      ctx.textAlign = 'left';
      ctx.fillStyle = 'rgba(255,255,255,0.6)';
      ctx.fillText(k, x + 14 * s, ry);
      ctx.textAlign = 'right';
      ctx.fillStyle = '#fff';
      ctx.fillText(v, x + pw - 14 * s, ry);
    });
    ctx.restore();
  }

  /* 7 ─ status line top-right */
  ctx.save();
  ctx.textAlign = 'right';
  ctx.font = `600 ${12 * s}px Inter, system-ui, sans-serif`;
  ctx.fillStyle = tracking ? C.green : C.amber;
  ctx.fillText(`${tracking ? '● TRACKING' : '● SEARCHING'}  ·  ${Math.round(stats.fps)} FPS`, W - 16 * s, 28 * s);
  ctx.restore();

  /* 8 ─ coaching banner */
  const message = frame?.blocker ?? stats.cue;
  if (message) {
    const kind = frame?.blocker ? 'warn' : stats.cueKind;
    const col = kind === 'good' ? C.green : C.amber;
    ctx.save();
    ctx.font = `700 ${22 * s}px Inter, system-ui, sans-serif`;
    const tw = ctx.measureText(message).width;
    const bw = tw + 48 * s, bh = 48 * s;
    const bx = (W - bw) / 2, by = H - bh - 24 * s;
    panel(ctx, bx, by, bw, bh, col);
    ctx.fillStyle = col;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(message, W / 2, by + bh / 2);
    ctx.restore();
  }
}
