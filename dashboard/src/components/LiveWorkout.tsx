/*
 * Athletic Assistant XR — Live AI Workout (computer vision + AR HUD)
 * ─────────────────────────────────────────────────────────────────
 * Webcam → MediaPipe Pose Landmarker (deep-learning pose model, runs
 * fully in the browser, no video leaves the device) → PoseCoach (rep
 * counting + form analysis) → AR HUD canvas + voice coaching.
 * Finished workouts are saved to logs/workout_sessions.log.
 */
'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Camera, CircleStop, Mic, MicOff, Play, Video, Download, CircleCheckBig, TriangleAlert } from 'lucide-react';
import { EXERCISES, PoseCoach, type ExerciseId, type FrameResult, type Landmark, type WorkoutSummary } from '@/lib/pose/poseCoach';
import { drawHud } from '@/lib/pose/hud';

/* Pin the CDN fallback to the installed package version. */
const MP_VERSION = '1.5.0';
const LOCAL_WASM = '/mediapipe/wasm';
const CDN_WASM = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MP_VERSION}/wasm`;
const LOCAL_MODEL = '/models/pose_landmarker_lite.task';
const CDN_MODEL =
  'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task';

/* Minimal shape of the landmarker we use (keeps the dynamic import typed). */
interface Landmarker {
  detectForVideo(video: HTMLVideoElement, timestamp: number): { landmarks: Landmark[][] };
  close(): void;
}

export interface Profile {
  userName: string;
  bmi: number | null;
  targetKcal: number | null;
}

type Status = 'idle' | 'loading' | 'running' | 'finished' | 'error';
type SaveState = 'idle' | 'saving' | 'saved' | 'error' | 'skipped';

async function exists(url: string) {
  try {
    const r = await fetch(url, { method: 'HEAD' });
    return r.ok;
  } catch {
    return false;
  }
}

export default function LiveWorkout({ profile }: { profile: Profile | null }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const landmarkerRef = useRef<Landmarker | null>(null);
  const coachRef = useRef<PoseCoach | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const cueRef = useRef<{ text: string; kind: 'good' | 'warn'; until: number } | null>(null);
  const lastSpokenRef = useRef(0);
  const lastScoreRef = useRef<number | null>(null);
  const fpsRef = useRef({ last: 0, value: 0 });
  const uiTickRef = useRef(0);
  const voiceRef = useRef(true);
  const weightRef = useRef(70);

  const [exercise, setExercise] = useState<ExerciseId>('squat');
  const [status, setStatus] = useState<Status>('idle');
  const [error, setError] = useState<string | null>(null);
  const [weight, setWeight] = useState(70);
  const [voice, setVoice] = useState(true);
  const [live, setLive] = useState({ reps: 0, partial: 0, last: null as number | null, issues: [] as string[] });
  const [summary, setSummary] = useState<WorkoutSummary | null>(null);
  const [saveState, setSaveState] = useState<SaveState>('idle');
  const [recording, setRecording] = useState(false);
  const [clipUrl, setClipUrl] = useState<string | null>(null);
  const [engine, setEngine] = useState<string>('');

  /* restore saved body weight */
  useEffect(() => {
    const w = Number(localStorage.getItem('aa.weightKg'));
    if (w > 20 && w < 300) { setWeight(w); weightRef.current = w; }
  }, []);
  useEffect(() => { voiceRef.current = voice; }, [voice]);
  useEffect(() => {
    weightRef.current = weight;
    if (weight > 20 && weight < 300) localStorage.setItem('aa.weightKg', String(weight));
  }, [weight]);

  const speak = useCallback((text: string, interrupt = false) => {
    if (!voiceRef.current || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    if (interrupt) window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.rate = 1.1;
    window.speechSynthesis.speak(u);
  }, []);

  /* ── Load the pose model once (local files first, CDN fallback) ── */
  const loadLandmarker = useCallback(async (): Promise<Landmarker> => {
    if (landmarkerRef.current) return landmarkerRef.current;
    const { FilesetResolver, PoseLandmarker } = await import('@mediapipe/tasks-vision');
    const wasmPath = (await exists(`${LOCAL_WASM}/vision_wasm_internal.js`)) ? LOCAL_WASM : CDN_WASM;
    const modelPath = (await exists(LOCAL_MODEL)) ? LOCAL_MODEL : CDN_MODEL;
    const fileset = await FilesetResolver.forVisionTasks(wasmPath);
    const make = (delegate: 'GPU' | 'CPU') =>
      PoseLandmarker.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: modelPath, delegate },
        runningMode: 'VIDEO',
        numPoses: 1,
        minPoseDetectionConfidence: 0.5,
        minPosePresenceConfidence: 0.5,
        minTrackingConfidence: 0.5,
      });
    let lm: Landmarker;
    try {
      lm = (await make('GPU')) as unknown as Landmarker;
      setEngine('BlazePose Lite · GPU');
    } catch {
      lm = (await make('CPU')) as unknown as Landmarker;
      setEngine('BlazePose Lite · CPU');
    }
    landmarkerRef.current = lm;
    return lm;
  }, []);

  /* ── Per-frame loop ─────────────────────────────────────────────── */
  const loop = useCallback(() => {
    const video = videoRef.current, canvas = canvasRef.current;
    const lmk = landmarkerRef.current, coach = coachRef.current;
    if (!video || !canvas || !lmk || !coach) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    if (video.readyState >= 2) {
      const now = performance.now();
      const fps = fpsRef.current;
      if (fps.last) fps.value = fps.value * 0.9 + (1000 / (now - fps.last)) * 0.1;
      fps.last = now;

      let landmarks: Landmark[] | null = null;
      try {
        landmarks = lmk.detectForVideo(video, now).landmarks[0] ?? null;
      } catch (e) {
        console.error('Pose detection failed', e);
      }
      const aspect = video.videoWidth / video.videoHeight;
      const frame: FrameResult = coach.update(landmarks, now, aspect);

      for (const ev of frame.events) {
        if (ev.kind === 'rep') {
          lastScoreRef.current = ev.repScore ?? null;
          cueRef.current = { text: ev.repScore && ev.repScore >= 80 ? 'Great rep!' : `Rep ${ev.message}`, kind: 'good', until: now + 1200 };
          speak(ev.message, true);
        } else if (ev.kind === 'partial') {
          lastScoreRef.current = ev.repScore ?? null;
          cueRef.current = { text: ev.message, kind: 'warn', until: now + 2500 };
          if (now - lastSpokenRef.current > 2000) { speak(ev.message); lastSpokenRef.current = now; }
        } else {
          cueRef.current = { text: ev.message, kind: 'warn', until: now + 2500 };
          if (now - lastSpokenRef.current > 2500) { speak(ev.message); lastSpokenRef.current = now; }
        }
      }
      /* live form issue (mid-rep) when no other cue is showing */
      if ((!cueRef.current || cueRef.current.until < now) && frame.phase === 'inRep' && frame.activeIssues[0]) {
        cueRef.current = { text: frame.activeIssues[0].message, kind: 'warn', until: now + 600 };
      }
      const cue = cueRef.current && cueRef.current.until > now ? cueRef.current : null;
      const sum = coach.summary(weightRef.current);

      drawHud(ctx, video, landmarks, frame, {
        exerciseName: coach.def.name,
        reps: coach.fullReps,
        partialReps: coach.partialReps,
        lastRepScore: lastScoreRef.current,
        elapsedSec: sum.durationSec,
        caloriesSoFar: sum.calories,
        bmi: profile?.bmi ?? null,
        targetKcal: profile?.targetKcal ?? null,
        cue: cue?.text ?? null,
        cueKind: cue?.kind ?? null,
        fps: fps.value,
      });

      /* refresh the React side panel ~4×/s, not every frame */
      if (now - uiTickRef.current > 250) {
        uiTickRef.current = now;
        setLive({
          reps: coach.fullReps,
          partial: coach.partialReps,
          last: lastScoreRef.current,
          issues: coach.reps.slice(-5).reverse().map((r, i) =>
            `${r.full ? '✓' : '½'} Rep ${coach.reps.length - i}: ${r.score}${r.issues[0] ? ' · ' + r.issues[0] : ''}`),
        });
      }
    }
    rafRef.current = requestAnimationFrame(loop);
  }, [profile, speak]);

  /* ── Start / stop ───────────────────────────────────────────────── */
  const start = useCallback(async () => {
    setError(null);
    setSummary(null);
    setSaveState('idle');
    setClipUrl(null);
    setStatus('loading');
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('This browser cannot access a camera. Try Chrome, Edge or Safari over http://localhost.');
      const [stream] = await Promise.all([
        navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' }, audio: false }),
        loadLandmarker(),
      ]);
      streamRef.current = stream;
      const video = videoRef.current!;
      video.srcObject = stream;
      await video.play();
      const canvas = canvasRef.current!;
      canvas.width = video.videoWidth || 1280;
      canvas.height = video.videoHeight || 720;
      coachRef.current = new PoseCoach(exercise);
      lastScoreRef.current = null;
      cueRef.current = { text: EXERCISES[exercise].setupHint, kind: 'good', until: performance.now() + 4000 };
      setLive({ reps: 0, partial: 0, last: null, issues: [] });
      setStatus('running');
      speak(`Starting ${EXERCISES[exercise].name}s. ${EXERCISES[exercise].setupHint}`, true);
      rafRef.current = requestAnimationFrame(loop);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setError(/denied|NotAllowed/i.test(msg) ? 'Camera permission was denied. Allow camera access in your browser and try again.' : msg);
      setStatus('error');
      streamRef.current?.getTracks().forEach((t) => t.stop());
    }
  }, [exercise, loadLandmarker, loop, speak]);

  const stopRecording = useCallback(() => {
    if (recorderRef.current && recorderRef.current.state !== 'inactive') recorderRef.current.stop();
    setRecording(false);
  }, []);

  const stop = useCallback(async () => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
    stopRecording();
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    const coach = coachRef.current;
    if (!coach) { setStatus('idle'); return; }
    const s = coach.summary(weightRef.current);
    setSummary(s);
    setStatus('finished');
    speak(`Workout complete. ${s.reps} reps, form score ${s.formScore}.`, true);

    if (s.reps + s.partialReps === 0) { setSaveState('skipped'); return; }
    setSaveState('saving');
    try {
      const res = await fetch('/api/workouts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...s, userName: profile?.userName ?? 'Athlete' }),
      });
      setSaveState(res.ok ? 'saved' : 'error');
    } catch {
      setSaveState('error');
    }
  }, [profile, speak, stopRecording]);

  /* ── Demo clip recording (canvas → video file) ─────────────────── */
  const toggleRecording = useCallback(() => {
    if (recording) { stopRecording(); return; }
    const canvas = canvasRef.current;
    if (!canvas || typeof MediaRecorder === 'undefined') {
      setError('Recording is not supported in this browser.');
      return;
    }
    const type = ['video/webm;codecs=vp9', 'video/webm', 'video/mp4'].find((t) => MediaRecorder.isTypeSupported(t));
    const rec = new MediaRecorder(canvas.captureStream(30), type ? { mimeType: type } : undefined);
    chunksRef.current = [];
    rec.ondataavailable = (e) => { if (e.data.size) chunksRef.current.push(e.data); };
    rec.onstop = () => {
      const blob = new Blob(chunksRef.current, { type: rec.mimeType || 'video/webm' });
      setClipUrl((old) => { if (old) URL.revokeObjectURL(old); return URL.createObjectURL(blob); });
    };
    rec.start(500);
    recorderRef.current = rec;
    setRecording(true);
  }, [recording, stopRecording]);

  /* cleanup on unmount */
  useEffect(() => () => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    streamRef.current?.getTracks().forEach((t) => t.stop());
    landmarkerRef.current?.close();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) window.speechSynthesis.cancel();
  }, []);

  const running = status === 'running';
  const def = EXERCISES[exercise];
  const clipExt = clipUrl && recorderRef.current?.mimeType.includes('mp4') ? 'mp4' : 'webm';

  return (
    <div className="workout-layout">
      {/* ── Camera / AR stage ── */}
      <div className="glass-card workout-stage">
        <video ref={videoRef} playsInline muted style={{ display: 'none' }} />
        <canvas ref={canvasRef} className="workout-canvas" style={{ display: running ? 'block' : 'none' }} />
        {!running && (
          <div className="workout-placeholder">
            {status === 'loading' ? (
              <>
                <div className="spinner" />
                <p>Loading the pose model and camera…</p>
              </>
            ) : status === 'finished' && summary ? (
              <div style={{ textAlign: 'center' }}>
                <CircleCheckBig size={48} color="var(--accent-green)" />
                <h2 style={{ marginTop: '1rem' }}>Workout complete</h2>
                <div className="summary-grid">
                  <div><span>{summary.reps}</span><small>full reps</small></div>
                  <div><span>{summary.partialReps}</span><small>partial reps</small></div>
                  <div><span>{summary.formScore}</span><small>form score</small></div>
                  <div><span>{summary.calories}</span><small>est. kcal</small></div>
                </div>
                <p style={{ opacity: 0.8 }}>Main thing to work on: <b>{summary.topIssue}</b></p>
                <p style={{ marginTop: '0.75rem', fontSize: '0.85rem', opacity: 0.7 }}>
                  {saveState === 'saved' && '✓ Saved to logs/workout_sessions.log'}
                  {saveState === 'saving' && 'Saving…'}
                  {saveState === 'error' && 'Could not save this workout. Is the dashboard running with npm run dev?'}
                  {saveState === 'skipped' && 'No reps detected, so nothing was saved.'}
                </p>
                <Link href="/" className="btn btn-ghost" style={{ marginTop: '1rem' }}>View progress on the dashboard</Link>
              </div>
            ) : (
              <>
                <Camera size={56} color="var(--accent-cyan)" />
                <h2 style={{ marginTop: '1rem' }}>AI Form Coach</h2>
                <p style={{ maxWidth: 460, opacity: 0.75, textAlign: 'center' }}>
                  Pick an exercise and press Start. A deep-learning pose model tracks 33 body points from
                  your webcam, counts your reps and coaches your form in real time. Video never leaves this computer.
                </p>
              </>
            )}
            {error && (
              <p className="workout-error"><TriangleAlert size={16} /> {error}</p>
            )}
          </div>
        )}
      </div>

      {/* ── Control panel ── */}
      <aside className="workout-panel">
        <div className="glass-card">
          <h3 className="panel-title">Exercise</h3>
          <div className="exercise-list">
            {(Object.keys(EXERCISES) as ExerciseId[]).map((id) => (
              <button
                key={id}
                className={`exercise-btn ${exercise === id ? 'active' : ''}`}
                onClick={() => setExercise(id)}
                disabled={running || status === 'loading'}
              >
                {EXERCISES[id].name}
              </button>
            ))}
          </div>
          <p className="hint">{def.setupHint}</p>

          <label className="field">
            <span>Body weight (kg) for calorie estimate</span>
            <input type="number" min={25} max={250} value={weight}
              onChange={(e) => setWeight(Number(e.target.value))} disabled={running} />
          </label>

          <div className="btn-row">
            {!running ? (
              <button className="btn btn-primary" onClick={start} disabled={status === 'loading'}>
                <Play size={18} /> {status === 'finished' ? 'New set' : 'Start'}
              </button>
            ) : (
              <button className="btn btn-danger" onClick={stop}><CircleStop size={18} /> Finish</button>
            )}
            <button className="btn btn-ghost" onClick={() => setVoice((v) => !v)} title="Voice coaching">
              {voice ? <Mic size={18} /> : <MicOff size={18} />} Voice {voice ? 'on' : 'off'}
            </button>
          </div>
          <div className="btn-row">
            <button className="btn btn-ghost" onClick={toggleRecording} disabled={!running}>
              <Video size={18} color={recording ? 'var(--accent-red)' : undefined} /> {recording ? 'Stop clip' : 'Record demo clip'}
            </button>
            {clipUrl && (
              <a className="btn btn-ghost" href={clipUrl} download={`athletic-assistant-${exercise}.${clipExt}`}>
                <Download size={18} /> Download clip
              </a>
            )}
          </div>
        </div>

        <div className="glass-card">
          <h3 className="panel-title">Live set</h3>
          <div className="live-stats">
            <div><span className="accent-text-cyan">{live.reps}</span><small>reps</small></div>
            <div><span style={{ color: 'var(--accent-yellow)' }}>{live.partial}</span><small>partial</small></div>
            <div><span style={{ color: 'var(--accent-green)' }}>{live.last ?? '—'}</span><small>last form</small></div>
          </div>
          <ul className="rep-log">
            {live.issues.length === 0 ? <li style={{ opacity: 0.5 }}>Reps will appear here</li> :
              live.issues.map((t, i) => <li key={i}>{t}</li>)}
          </ul>
          {engine && <p className="hint" style={{ marginTop: '0.75rem' }}>Model: {engine}</p>}
        </div>
      </aside>
    </div>
  );
}
