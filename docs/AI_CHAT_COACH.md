# Athletic Assistant XR — AI Chat Coach

A chat coach at `http://localhost:3000/coach`. It reads your logged workouts and BMI/BMR sessions, answers questions, and suggests changes to your diet and training plan. Nothing changes until you press **Apply**, and **Undo last change** puts the old plan back.

---

## 1. Run it

```bash
cd dashboard
npm install
npm run dev        # then open http://localhost:3000/coach
```

Meals need your BMR. Run the C app once (`make run`), enter your profile and choose **Save & Quit**. Workout advice improves as you record sets on the AI Form Coach page.

### Two modes

| Mode | Needs | What it can do |
|------|-------|----------------|
| **Built-in** (default) | Nothing. Works offline. | Understands common requests: progress, today's session, meals, "adjust my plan", goals, vegetarian or vegan, allergies, sore joints, training days, calories, protein and form tips. |
| **Claude AI** | A paid Anthropic API key | Free-form conversation about the same data, in your own words. |

To turn on Claude, copy `dashboard/.env.example` to `dashboard/.env.local`, add your key and restart the dashboard. Git ignores this file, so the key is not committed.

```
ANTHROPIC_API_KEY=your-key
```

| Setting | Effect |
|---------|--------|
| `COACH_PROVIDER=local` | Forces built-in mode, even if a key is set. |
| `COACH_PROVIDER=claude` | Uses a saved `ant auth login` sign-in instead of a key ([CLI guide](https://platform.claude.com/docs/en/cli-sdks-libraries/cli/quickstart)). |
| `COACH_MODEL` | Changes the model. The default is `claude-opus-5-6`. Check [current models and prices](https://platform.claude.com/docs/en/about-claude/pricing) before you switch. |

If Claude cannot be reached, the built-in coach answers and the page says why.

### Privacy

In built-in mode nothing leaves your computer. In Claude mode, your message, recent chat, name, BMI, BMR, workout summary and plan are sent to Anthropic. The default model requires 30-day data retention by Anthropic. The page always shows which mode is on.

---

## 2. How it works

```mermaid
graph LR
    L[(Workout and session logs)] --> A[Log analysis]
    A --> C{Coach}
    C -->|no key| B[Built-in coach]
    C -->|key set| K[Claude]
    B --> P[Plan engine + safety limits]
    K -->|propose_plan_change| P
    P --> S[Suggestion card]
    S -->|Apply| J[(coach_state.json, coach_plan.txt)]
    J --> CLI[C app: menu c]
```

Both coaches use the same plan engine. Claude can only propose a change. The engine works out the meals and calories from the app's own food table and rejects anything outside the limits, so a wrong number from the model cannot reach your plan.

| File | Role |
|------|------|
| `dashboard/src/lib/coach/analysis.ts` | Turns the logs into progress, form trends and next targets. |
| `dashboard/src/lib/coach/plan.ts` | Builds plans, applies changes and checks the limits. |
| `dashboard/src/lib/coach/catalog.ts` | The 30 foods from `core/src/diet_plan.c`, plus the exercises. |
| `dashboard/src/lib/coach/localCoach.ts` | Built-in coach. |
| `dashboard/src/lib/coach/claudeCoach.ts` | Claude coach and its two tools. |
| `dashboard/src/lib/coach/store.ts` | Loads the logs, saves plans, chat and undo history. |
| `dashboard/src/components/CoachChat.tsx` | The page. |

### How the logs change the plan

| What the logs show | Change |
|--------------------|--------|
| Form below 70 | Reps cut by a third |
| More than 25% partial reps | Reps held |
| Good form | +2 reps under 10, otherwise +3, up to 25 |
| More than 14 days since the last set | Restart about 20% lighter |
| Weight not following the goal for 14+ days | 150 kcal up or down |

Weight trends come from changes in logged BMI, since height does not change.

### Safety limits

- Calories stay within 750 below and 600 above estimated daily needs, and never go below 1200 kcal or 90% of BMR.
- No weight-loss plan when BMI is under 18.5.
- Protein is at most 35% of calories.
- Foods and exercises that clash with your diet, allergies or sore joints are rejected.
- Chest pain, fainting, numbness or trouble breathing gets a fixed "stop and get medical help" answer before any AI runs.

These numbers are simple rules of thumb chosen for this project, not clinical advice. Allergen tags are guesses for typical recipes, so check labels.

---

## 3. Tests

```bash
cd dashboard && npm test
```
