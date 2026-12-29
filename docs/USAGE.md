# User manual and build guide

How to build, run and use every part of Athletic Assistant XR. New here? Start with the [quick start](../README.md#quick-start).

## Requirements

| Part | Needs |
|------|-------|
| C app | A C11 compiler (GCC or Clang) and `make`, on macOS or Linux. On Windows, use WSL. |
| Web dashboard | Node.js 22 or newer, and a modern browser |
| AI Form Coach | A webcam |
| Claude mode of the AI Chat Coach | Optional: an Anthropic API key |

## Commands

Run these from the project root. The C app and the dashboard share the `logs/` folder, so starting the C app from another folder would put its data where the dashboard can't see it.

| Command | What it does |
|---------|--------------|
| `make` | Builds the C app into `bin/` |
| `make run` | Builds and starts the C app |
| `make install` | Installs the dashboard, including the AI pose model |
| `make dashboard` | Starts the dashboard on <http://localhost:3000> |
| `make test` | Builds the C app and runs the dashboard unit tests |
| `make xr` | Builds with the `XR_ENABLED` flag. The XR functions are still stubs. |
| `make clean` | Removes compiled files. Your logs are kept. |

## The C app

Enter your profile once, then pick from the menu:

| Key | Screen |
|-----|--------|
| `b` | BMI and BMR |
| `w` | Weight plan |
| `s` | Stamina and VO₂ max estimate from a 1 km run |
| `d` | Diet plan |
| `e` | Exercise plan and weekly schedule |
| `v` | Workouts recorded by the AI Form Coach |
| `c` | Plan saved by the AI Chat Coach |
| `h` | Session history |
| `q` | Save and quit |

Use **`q`** to leave, because that is when your session is saved. Type numbers where numbers are asked for, since the app does not check for other input yet.

## The dashboard

| Page | What it does |
|------|--------------|
| `/` | Charts of your sessions and workouts |
| `/workout` | [AI Form Coach](AI_FORM_COACH.md): pick an exercise, press **Start** and allow camera access |
| `/coach` | [AI Chat Coach](AI_CHAT_COACH.md): ask questions and adjust your plan |

## Where your data is kept

Everything is stored in `logs/`, which Git ignores, so your data is never committed.

| File | Written by | Contents |
|------|------------|----------|
| `fitness_sessions.log` | C app | One CSV row per session: BMI, BMR, stamina, calories |
| `workout_sessions.log` | AI Form Coach | One CSV row per set: reps, form score, duration, main form issue |
| `coach_state.json` | AI Chat Coach | Plan, chat and undo history |
| `coach_plan.txt` | AI Chat Coach | The applied plan, shown by the C app |
| `xr_telemetry.log` | C app | Trace of calls to the XR stubs |

## Adding a real XR SDK

The XR layer defines an interface but does not drive a headset yet. To connect one, replace the `xr_log()` stubs in `core/src/xr_interface.c` with calls to your SDK (OpenXR, for example), then link its libraries in the `Makefile`.
