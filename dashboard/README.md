# Dashboard

The web part of [Athletic Assistant XR](../README.md), built with Next.js 14, React 18 and TypeScript.

```bash
npm install      # also downloads the AI pose model
npm run dev      # http://localhost:3000
```

| Path | Contents |
|------|----------|
| `src/app/` | Pages (`/`, `/workout`, `/coach`) and API routes |
| `src/components/` | React components |
| `src/lib/pose/` | Rep counter, form checks and the AR overlay |
| `src/lib/coach/` | Log analysis, plan engine, built-in coach and Claude coach |
| `tests/` | Unit tests (`npm test`, needs Node 22+) |

The dashboard reads and writes `../logs/`, which it shares with the C app. To turn on Claude in the chat coach, copy `.env.example` to `.env.local` and add your key.

Before you push, run `npm test`, `npm run lint` and `npm run build`.
