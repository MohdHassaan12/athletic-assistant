# Athletic Assistant XR — AI Form Coach

The AI Form Coach adds **computer vision**, a **deep-learning pose model** and an **augmented-reality HUD** to the project. It runs in the web dashboard at `http://localhost:3000/workout`. It uses only a normal laptop webcam, and all processing stays on your computer.

---

## 1. What it does

| Feature | How |
|---------|-----|
| 🧍 Body tracking | MediaPipe **Pose Landmarker (lite)**, a pretrained neural network that finds 33 body points in each webcam frame. It runs in the browser on WebAssembly, using the GPU when one is available. |
| 🔢 Rep counting | A state machine on the knee angle (squat) or elbow angle (push-up, curl), with hysteresis so camera jitter does not double count. |
| ✅ Form scoring | Each rep is scored out of 100. Points come off for shallow depth, form faults and reps that are too fast. |
| 🗣️ Live coaching | On-screen cues plus spoken feedback through the browser's Web Speech API, e.g. "Go lower", "Keep your chest up". |
| 🕶️ AR HUD | A colour-coded skeleton, a joint-angle ring, a rep panel that follows your head, a depth gauge beside your hips and a telemetry panel. All are drawn over the live video. |
| 🎥 Demo clips | Records the AR view to a video file with `MediaRecorder`. |
| 💾 Data pipeline | Saves each set to `logs/workout_sessions.log`. The dashboard charts and the C app (`[v]` menu) both read it. |

---

## 2. Architecture

```mermaid
graph LR
    CAM[Webcam] --> PL[Pose Landmarker<br/>deep-learning model]
    PL -->|33 landmarks / frame| PC[PoseCoach engine<br/>angles · reps · form]
    PC --> HUD[AR HUD canvas]
    PC --> VOICE[Voice coach]
    PC -->|on Finish| API[/api/workouts/]
    API --> LOG[(logs/workout_sessions.log)]
    LOG --> DASH[Dashboard charts]
    LOG --> CLI[C engine: menu v]
```

| File | Role |
|------|------|
| `dashboard/src/lib/pose/poseCoach.ts` | Pure TypeScript engine: geometry, exercise rules and the rep state machine. Unit-tested. |
| `dashboard/src/lib/pose/hud.ts` | Draws the AR heads-up display on a canvas. |
| `dashboard/src/components/LiveWorkout.tsx` | Camera, model loading, frame loop, voice, recording and saving. |
| `dashboard/src/app/api/workouts/route.ts` | Validates and appends workouts to the CSV log. |
| `dashboard/src/components/WorkoutSection.tsx` | Progress charts and coaching insight on the main dashboard. |
| `src/data_logger.c` → `logger_print_workouts()` | Shows AI workouts and a next-set tip in the terminal app. |

---

## 3. The algorithm

### Joint angle
For three landmarks A–B–C (for example hip–knee–ankle), the angle at B is

```
θ = arccos( (BA · BC) / (|BA| · |BC|) )
```

x is multiplied by the frame's aspect ratio first, because landmark x and y are normalised to different lengths. The angle is smoothed with an exponential moving average (α = 0.45).

### Rep state machine

```
idle ──(angle > exit)──▶ ready ──(angle < enter)──▶ inRep ──(angle > exit)──▶ ready
                                                    │ track min angle + form faults
```

| Exercise | Tracked angle | Enter | Exit | Full-rep depth | Form checks |
|----------|---------------|-------|------|----------------|-------------|
| Squat | hip–knee–ankle | < 150° | > 162° | ≤ 100° | torso lean > 50° → "Keep your chest up" |
| Push-up | shoulder–elbow–wrist | < 140° | > 155° | ≤ 95° | shoulder–hip–ankle < 155° → "Keep your hips in line"; body must be near-horizontal |
| Bicep curl | shoulder–elbow–wrist | < 130° | > 145° | ≤ 60° | upper-arm drift > 35° → "Keep your elbow pinned"; torso lean > 20° → "Don't swing" |

The tracker uses whichever body side the camera sees more clearly.

### Rep score
```
score = 100 − 20 × (distinct form faults) − 10 (if rep < 0.9 s)
partial rep → score capped at 60
```

### Calorie estimate
```
kcal ≈ MET × body weight (kg) × duration (h)
```
MET values used: squat 5.0, push-up 8.0, curl 3.5. These are rough approximations based on general calisthenics and resistance-training categories. Verify them against the *Compendium of Physical Activities* before quoting them as precise.

---

## 4. Limits to mention in a demo

- The thresholds were tuned on synthetic skeletons and general guidance, not validated on a labelled dataset. Treat the form score as coaching feedback, not a clinical measure.
- A 2-D camera cannot see depth well. Side-on (or a slight angle) works best for squats and curls. Push-ups need the camera at floor level, side-on.
- One person at a time (`numPoses: 1`).
- Calories are an estimate.

---

## 5. Tests

```bash
cd dashboard
npm test          # 12 unit tests for the rep counter and form checks (Node 22+)
```
