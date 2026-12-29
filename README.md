<div align="center">

<img src="assets/branding/logo.png" alt="Athletic Assistant logo" width="96">

# Athletic Assistant XR

**A fitness coach that watches your form, tracks your progress and adapts your plan.**

A C fitness engine, a web dashboard and two AI coaches that share the same data.

[![CI](https://github.com/MohdHassaan12/athletic-assistant/actions/workflows/ci.yml/badge.svg)](https://github.com/MohdHassaan12/athletic-assistant/actions/workflows/ci.yml)
![C11](https://img.shields.io/badge/C11-00599C?logo=c&logoColor=white)
![Next.js 14](https://img.shields.io/badge/Next.js_14-000000?logo=nextdotjs&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)
![MediaPipe](https://img.shields.io/badge/MediaPipe-Pose-0097A7)

[Quick start](#quick-start) · [Features](#features) · [How it works](#how-it-works) · [Docs](docs/README.md)

<img src="assets/screenshots/form-coach.jpg" alt="AI Form Coach drawing a skeleton, knee angle and rep counter over an athlete" width="820">

</div>

## Features

| | |
|---|---|
| **🎥 AI Form Coach** | Counts squats, push-ups and curls through your webcam, scores each rep and tells you what to fix, out loud. Video stays on your computer. |
| **💬 AI Chat Coach** | Reads your logs and suggests changes to your meals and training. Nothing is saved until you press **Apply**. Works free and offline, or with Claude if you add an API key. |
| **📊 Web dashboard** | Charts your BMI, stamina, reps and form score over time. |
| **⚙️ C fitness engine** | A terminal app for BMI, BMR, stamina, weight goals, diet plans from a 30-item food table, and a 7-day workout schedule. |

<table>
  <tr>
    <td width="50%"><img src="assets/screenshots/dashboard.png" alt="Dashboard with stats and workout charts"></td>
    <td width="50%"><img src="assets/screenshots/chat-coach.png" alt="Chat coach suggesting plan changes with an Apply button"></td>
  </tr>
  <tr>
    <td align="center"><b>Dashboard</b></td>
    <td align="center"><b>AI Chat Coach</b></td>
  </tr>
</table>

<sub>Screenshots use sample data, and the form coach is shown on a still photo.</sub>

## Quick start

You need a C compiler, `make` and [Node.js 22+](https://nodejs.org). On Windows, use WSL.

```bash
git clone https://github.com/MohdHassaan12/athletic-assistant.git
cd athletic-assistant

make run          # 1. Create your profile in the C app, then press q to save

make install      # 2. Install the dashboard (first time only)
make dashboard    # 3. Open http://localhost:3000
```

| Open | To |
|------|----|
| [localhost:3000](http://localhost:3000) | See your progress |
| [localhost:3000/workout](http://localhost:3000/workout) | Train with the AI Form Coach |
| [localhost:3000/coach](http://localhost:3000/coach) | Talk to the AI Chat Coach |

**Want free-form chat with Claude?** Copy `dashboard/.env.example` to `dashboard/.env.local` and add your Anthropic API key. The [chat coach guide](docs/AI_CHAT_COACH.md) covers cost, privacy and settings.

## How it works

Every part reads and writes the same `logs/` folder on your computer, so a set you do on camera shows up in the dashboard, the chat coach and the terminal.

```mermaid
flowchart LR
    CAM([Webcam]) --> FORM[AI Form Coach<br/>pose model + rep counter]
    CLI[C fitness engine] <--> LOGS[(logs/)]
    FORM --> LOGS
    LOGS --> DASH[Web dashboard]
    LOGS <--> CHAT[AI Chat Coach<br/>built-in or Claude]
```

## Project structure

```
athletic-assistant/
├── core/                 C fitness engine
│   ├── include/          Headers
│   └── src/              BMI, diet, exercise, stamina, logging, XR stubs
├── dashboard/            Next.js web app
│   ├── src/app/          Pages and API routes
│   ├── src/components/   React components
│   ├── src/lib/pose/     Rep counting, form checks, AR overlay
│   ├── src/lib/coach/    Plan engine and chat coaches
│   └── tests/            Unit tests
├── docs/                 Guides, formulas and project specification
├── assets/               Logo, screenshots and media
├── .github/workflows/    Automated build and tests
└── Makefile              One place to build, run and test everything
```

## Development

```bash
make test       # build the C app and run the unit tests
make clean      # remove compiled files (your logs are kept)
```

GitHub Actions builds the C app on Linux and macOS, and tests, lints and builds the dashboard on every pull request.

## Current limits

- The form coach has been tested on simulated movement and a still photo, not yet on a real person training. Rep counting may need tuning.
- The chat coach's Claude mode has been tested against a simulated API only.
- The XR layer is an interface with stubs. It does not support a headset yet.
- Calories, form scores and plans are estimates, **not medical advice**.

## Team

| Name | Role |
|------|------|
| **Md Hassan** | Lead Developer |
| **Ayyan Eqbal** | Systems Architect |
| **Intekhab Ahmad** | Data Engineer |
| **Adeeb Asif** | Documentation & QA |
