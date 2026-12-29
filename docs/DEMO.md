# Athletic Assistant XR — Demo Guide

A 5-minute walkthrough of the whole system: C engine → AI form coach → dashboard.

## Before the demo (one time)

```bash
# 1. Build the C engine
make

# 2. Install the dashboard. This also copies the AI model runtime into public/
cd dashboard
npm install
npm run fetch-model     # only if install could not download the model
npm test                # optional: all tests should pass
```

The model and runtime are served locally, so the demo works without internet once installed.

**Room setup:** a well-lit room, plain background if possible, and about 2–3 m between you and the laptop so your whole body fits in the frame. Prop the laptop up for squats and curls. For push-ups, put it on the floor, side-on.

## Running it

Terminal 1:
```bash
cd dashboard && npm run dev
```
Then open **http://localhost:3000** in Chrome, Edge or Safari, and allow camera access when asked.

Terminal 2 (from the project root):
```bash
make run
```

## Script

| Step | What to show | What to say |
|------|--------------|-------------|
| 1 | `make run`: create a profile and open `[b]` BMI and `[e]` exercise plan | "The core engine is C11. It computes BMI, BMR, VO₂ max, a diet plan and a weekly schedule." |
| 2 | Dashboard home | "Every session is logged to CSV and visualised here." |
| 3 | **AI Form Coach** → Squat → Start | "A deep-learning pose model finds 33 body points in each frame, in the browser, with no cloud." |
| 4 | Do 3 good squats, then 1 shallow one | Point at the rep counter, the depth gauge filling and the angle ring. The shallow rep is counted as partial and the coach says "Go lower". |
| 5 | Lean forward on a squat | The skeleton turns amber with the cue "Keep your chest up", and the rep's form score drops. |
| 6 | Press **Record demo clip** during a set | "The AR view can be exported as a video." |
| 7 | **Finish** | The summary shows reps, form score, calories and the main issue. It's saved to `logs/workout_sessions.log`. |
| 8 | Back to the dashboard | New stats, reps and form chart, and a coaching insight. |
| 9 | Terminal: `[v] AI Form Coach Workouts` | "The C engine reads the same log and suggests the next set: one data pipeline across C and the web." |

## If something goes wrong

| Problem | Fix |
|---------|-----|
| "Camera permission was denied" | Allow the camera in the browser's site settings and reload. On macOS, also check System Settings → Privacy & Security → Camera. |
| "Step back so your whole body is visible" | Move further away or tilt the laptop screen. |
| Reps not counting | Turn side-on to the camera and make the movement fuller. Check the angle ring changes as you move. |
| Model is slow (low FPS) | Close other tabs. The app falls back from GPU to CPU automatically. |
| Workout not saved | It must run through `npm run dev` / `npm start` (the API route writes the log file), not as a static export. |
