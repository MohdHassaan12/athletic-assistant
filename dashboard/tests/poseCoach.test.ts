/*
 * Unit tests for the pose coach engine, using synthetic skeletons.
 * Run: npm test   (Node 22+, uses built-in type stripping)
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PoseCoach, jointAngle, LM, type Landmark } from '../src/lib/pose/poseCoach.ts';

const blank = (): Landmark[] =>
  Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, z: 0, visibility: 0.99 }));

const rad = (d: number) => (d * Math.PI) / 180;

/** Side-on squat skeleton (right side) with a given knee angle and torso lean. */
function squatPose(kneeDeg: number, leanDeg = 20): Landmark[] {
  const lm = blank();
  const ankle = { x: 0.5, y: 0.9 };
  const shin = 0.22, thigh = 0.22, torso = 0.28;
  // shin tilts forward 15° from vertical; thigh direction from knee by knee angle
  const shinDir = rad(-90 + 15);                 // pointing up-forward
  const knee = { x: ankle.x + shin * Math.cos(shinDir), y: ankle.y + shin * Math.sin(shinDir) };
  const back = shinDir + Math.PI;                // knee → ankle direction
  const thighDir = back + rad(kneeDeg);          // rotate to get knee → hip
  const hip = { x: knee.x + thigh * Math.cos(thighDir), y: knee.y + thigh * Math.sin(thighDir) };
  const torsoDir = rad(-90 + leanDeg);
  const shoulder = { x: hip.x + torso * Math.cos(torsoDir), y: hip.y + torso * Math.sin(torsoDir) };
  for (const [i, p] of [[LM.R_ANKLE, ankle], [LM.R_KNEE, knee], [LM.R_HIP, hip], [LM.R_SHOULDER, shoulder]] as const)
    lm[i] = { ...lm[i], ...p };
  // hide the left side so the right side is chosen
  for (const i of [LM.L_ANKLE, LM.L_KNEE, LM.L_HIP, LM.L_SHOULDER]) lm[i] = { ...lm[i], visibility: 0.1 };
  return lm;
}

/** Push-up skeleton: horizontal body, elbow angle varies. */
function pushupPose(elbowDeg: number, hipSag = 0): Landmark[] {
  const lm = blank();
  lm[LM.R_ANKLE] = { x: 0.85, y: 0.8, visibility: 0.99 };
  lm[LM.R_HIP] = { x: 0.6, y: 0.72 + hipSag, visibility: 0.99 };
  lm[LM.R_SHOULDER] = { x: 0.35, y: 0.65, visibility: 0.99 };
  const upper = 0.12;
  // wrist directly below shoulder on the floor; place elbow so the angle matches
  const wrist = { x: 0.35, y: 0.65 + upper * 2 * Math.sin(rad(elbowDeg / 2)) };
  const mid = { x: 0.35, y: (0.65 + wrist.y) / 2 };
  const half = Math.abs(wrist.y - 0.65) / 2;
  const off = Math.sqrt(Math.max(0, upper * upper - half * half));
  lm[LM.R_WRIST] = { ...wrist, visibility: 0.99 };
  lm[LM.R_ELBOW] = { x: mid.x + off, y: mid.y, visibility: 0.99 };
  for (const i of [LM.L_ANKLE, LM.L_HIP, LM.L_SHOULDER, LM.L_ELBOW, LM.L_WRIST]) lm[i] = { ...lm[i], visibility: 0.1 };
  return lm;
}

/** Feed a sequence of angles, 30 fps, with `hold` frames per angle. */
function run(coach: PoseCoach, poses: Landmark[][], hold = 3, t0 = 0) {
  let t = t0;
  const events = [];
  for (const p of poses) for (let k = 0; k < hold; k++) {
    events.push(...coach.update(p, t).events);
    t += 33;
  }
  return { events, t };
}

const sweep = (from: number, to: number, step: number) => {
  const out: number[] = [];
  if (from > to) for (let a = from; a >= to; a -= step) out.push(a);
  else for (let a = from; a <= to; a += step) out.push(a);
  return out;
};

test('jointAngle: right angle', () => {
  const a = jointAngle({ x: 0, y: 1 }, { x: 0, y: 0 }, { x: 1, y: 0 });
  assert.ok(Math.abs(a - 90) < 1e-6);
});

test('synthetic squat skeleton produces the requested knee angle', () => {
  const lm = squatPose(95);
  const a = jointAngle(lm[LM.R_HIP], lm[LM.R_KNEE], lm[LM.R_ANKLE]);
  assert.ok(Math.abs(a - 95) < 0.5, `got ${a}`);
});

test('counts 3 full squats', () => {
  const coach = new PoseCoach('squat');
  const one = [...sweep(175, 85, 5), ...sweep(85, 175, 5)].map((k) => squatPose(k));
  run(coach, [...one, ...one, ...one]);
  assert.equal(coach.fullReps, 3);
  assert.equal(coach.partialReps, 0);
});

test('shallow squat is a partial rep with a depth cue', () => {
  const coach = new PoseCoach('squat');
  const shallow = [...sweep(175, 125, 5), ...sweep(125, 175, 5)].map((k) => squatPose(k));
  const { events } = run(coach, shallow);
  assert.equal(coach.fullReps, 0);
  assert.equal(coach.partialReps, 1);
  assert.ok(events.some((e) => e.kind === 'partial' && /lower/i.test(e.message)));
});

test('jitter around the threshold does not double count', () => {
  const coach = new PoseCoach('squat');
  const angles = [175, 170, 152, 149, 151, 148, 152, 150, 120, 90, 120, 158, 161, 158, 161, 170, 175];
  run(coach, angles.map((k) => squatPose(k)));
  assert.equal(coach.reps.length, 1);
});

test('excessive forward lean is flagged and lowers the score', () => {
  const coach = new PoseCoach('squat');
  const one = [...sweep(175, 85, 5), ...sweep(85, 175, 5)].map((k) => squatPose(k, k < 130 ? 65 : 20));
  const { events } = run(coach, one);
  assert.equal(coach.fullReps, 1);
  assert.ok(events.some((e) => e.kind === 'cue' && /chest/i.test(e.message)));
  assert.ok(coach.reps[0].score <= 80);
});

test('too-fast rep gets a tempo cue', () => {
  const coach = new PoseCoach('squat');
  const one = [...sweep(175, 85, 15), ...sweep(85, 175, 15)].map((k) => squatPose(k));
  const { events } = run(coach, one, 2);   // ~0.8 s for the whole rep
  assert.equal(coach.reps.length, 1);
  assert.ok(events.some((e) => /slow down/i.test(e.message)));
});

test('push-ups: counts reps and flags sagging hips', () => {
  const coach = new PoseCoach('pushup');
  const good = [...sweep(170, 80, 5), ...sweep(80, 170, 5)].map((e) => pushupPose(e));
  const sag = [...sweep(170, 80, 5), ...sweep(80, 170, 5)].map((e) => pushupPose(e, 0.12));
  const { events } = run(coach, [...good, ...sag]);
  assert.equal(coach.fullReps, 2);
  assert.ok(events.some((e) => /hips/i.test(e.message)));
});

test('push-up not counted when standing upright', () => {
  const coach = new PoseCoach('pushup');
  const standing = squatPose(175);
  const r = coach.update(standing, 0);
  assert.ok(r.blocker);
});

test('low visibility returns a setup message instead of counting', () => {
  const coach = new PoseCoach('curl');
  const lm = blank().map((l) => ({ ...l, visibility: 0.2 }));
  const r = coach.update(lm, 0);
  assert.match(r.blocker ?? '', /visible/);
  assert.equal(coach.reps.length, 0);
});

test('summary: score, calories and top issue', () => {
  const coach = new PoseCoach('squat');
  const one = [...sweep(175, 85, 5), ...sweep(85, 175, 5)].map((k) => squatPose(k));
  const shallow = [...sweep(175, 125, 5), ...sweep(125, 175, 5)].map((k) => squatPose(k));
  const { t } = run(coach, [...one, ...shallow, ...shallow]);
  coach.update(squatPose(175), t + 60_000); // one minute later
  const s = coach.summary(70);
  assert.equal(s.reps, 1);
  assert.equal(s.partialReps, 2);
  assert.match(s.topIssue, /lower/i);
  assert.ok(s.formScore > 0 && s.formScore < 100);
  assert.ok(s.calories > 0);
});

/** Standing, side-on bicep curl skeleton with a given elbow angle. */
function curlPose(elbowDeg: number, elbowDrift = 0): Landmark[] {
  const lm = blank();
  lm[LM.R_HIP] = { x: 0.5, y: 0.6, visibility: 0.99 };
  lm[LM.R_SHOULDER] = { x: 0.5, y: 0.3, visibility: 0.99 };
  const upper = 0.15, fore = 0.14;
  const upperDir = rad(90 - elbowDrift);                 // straight down, optionally swung forward
  const elbow = { x: 0.5 + upper * Math.cos(upperDir), y: 0.3 + upper * Math.sin(upperDir) };
  const back = upperDir + Math.PI;                       // elbow → shoulder
  const foreDir = back - rad(elbowDeg);
  lm[LM.R_ELBOW] = { ...elbow, visibility: 0.99 };
  lm[LM.R_WRIST] = { x: elbow.x + fore * Math.cos(foreDir), y: elbow.y + fore * Math.sin(foreDir), visibility: 0.99 };
  for (const i of [LM.L_HIP, LM.L_SHOULDER, LM.L_ELBOW, LM.L_WRIST]) lm[i] = { ...lm[i], visibility: 0.1 };
  return lm;
}

test('curls: counts reps and flags a swinging elbow', () => {
  const coach = new PoseCoach('curl');
  const good = [...sweep(170, 40, 5), ...sweep(40, 170, 5)].map((e) => curlPose(e));
  const swing = [...sweep(170, 40, 5), ...sweep(40, 170, 5)].map((e) => curlPose(e, e < 100 ? 50 : 0));
  const { events } = run(coach, [...good, ...good, ...swing]);
  assert.equal(coach.fullReps, 3);
  assert.equal(coach.reps[0].score, 100);
  assert.ok(events.some((e) => /elbow/i.test(e.message)));
});
