/*
 * Athletic Assistant XR — Built-in Coach
 * Works offline with no API key. It matches the question to a small set of
 * intents and answers from the logs and the plan engine.
 */

import { adaptToLogs, DAYS, formatDay, formatFood, goalKcal, kcalRange, MEALS, mealTotals, type PlanChange, type Profile } from './plan.ts';
import { weightPhrase } from './analysis.ts';
import type { CoachContext, CoachReply } from './context.ts';
import type { Allergen, BodyPart } from './catalog.ts';

const PARTS: [BodyPart, RegExp][] = [
  ['knee', /\bknees?\b/], ['shoulder', /\bshoulders?\b/], ['back', /\b(?:lower |upper |my )back\b|\bback (?:pain|ache|hurts|is sore)|\bbackache/],
  ['wrist', /\bwrists?\b/], ['elbow', /\belbows?\b/],
];
const ALLERGENS: [Allergen, RegExp][] = [
  ['dairy', /\b(?:dairy|lactose|milk)\b/], ['gluten', /\b(?:gluten|wheat|coeliac|celiac)\b/], ['nuts', /\b(?:pea)?nuts?\b/],
  ['eggs', /\beggs?\b/], ['fish', /\b(?:fish|seafood)\b/], ['soy', /\b(?:soya?|tofu)\b/],
];
const NUMBER_WORDS: Record<string, number> = { two: 2, three: 3, four: 4, five: 5, six: 6 };

/** Checked before either coach answers, so urgent symptoms never wait on a model. */
export function urgentReply(message: string): string | null {
  if (!/chest (?:pain|tight|pressure)|(?:can'?t|cannot|trouble|hard to) breath|faint(?:ed|ing)|passed out|blacked out|numb(?:ness)? (?:in|down)/i.test(message)) return null;
  return 'Please stop exercising now. Chest pain, fainting, numbness or trouble breathing can be serious, and I am not able to assess them. If it is happening now or came on suddenly, call your local emergency number. If it has passed, see a doctor before you train again.';
}

function readChange(q: string, profile: Profile): { change: PlanChange; notes: string[] } {
  const p: Partial<Profile> = {};
  const change: PlanChange = {};
  const notes: string[] = [];

  if (/\bvegan\b/.test(q)) p.diet = 'vegan';
  else if (/\bvegetarian|\bveggie\b|(?:no|don'?t eat|without) meat/.test(q)) p.diet = 'vegetarian';
  if (/(?:not|no longer|stopped being) (?:a )?(?:vegan|vegetarian)|eat meat again/.test(q)) p.diet = 'any';

  if (/allerg|intoleran|avoid|\bno\b|without|don'?t (?:eat|like)|can'?t (?:eat|have)|coeliac|celiac|-free\b/.test(q)) {
    const found = ALLERGENS.filter(([, re]) => re.test(q)).map(([a]) => a);
    const all = Array.from(new Set([...profile.avoidAllergens, ...found]));
    if (all.length > profile.avoidAllergens.length) {
      p.avoidAllergens = all;
      notes.push('My ingredient tags are a guide only. With an allergy, always check the label.');
    }
  }

  const parts = PARTS.filter(([, re]) => re.test(q)).map(([a]) => a);
  if (parts.length) {
    const better = /better|healed|recovered|(?:no longer|doesn'?t|stopped|not) (?:hurt|sore|ach|pain)|fine now/.test(q);
    if (better) p.avoidParts = profile.avoidParts.filter((x) => !parts.includes(x));
    else if (/hurt|pain|sore|ach(?:e|es|ing)\b|injur|sprain|twinge/.test(q)) {
      p.avoidParts = Array.from(new Set([...profile.avoidParts, ...parts]));
      notes.push('If the pain is sharp, swollen or lasts more than a few days, see a doctor or physiotherapist before loading it.');
    }
  }

  const days = q.match(/\b([2-6]|two|three|four|five|six)\s*(?:x|times|days)\b/);
  if (days && /week|train|workout|work out|exercise|only|gym/.test(q)) p.trainingDays = Number(days[1]) || NUMBER_WORDS[days[1]];

  if (/(?:lose|drop|cut|burn) (?:some |my |a bit of |body )*(?:weight|fat|kilos?|kgs?|pounds)|fat loss|weight loss|slim/.test(q)) p.goal = 'lose';
  else if (/(?:gain|build|put on|add) (?:some |more |lean )*(?:weight|muscle|mass)|bulk|get bigger/.test(q)) p.goal = 'gain';
  else if (/maintain|stay the same|keep my weight/.test(q)) p.goal = 'maintain';

  if (/\bi(?:'m| am) (?:a )?beginner|plan .*too hard|make it easier/.test(q)) p.level = Math.max(1, /beginner/.test(q) ? 1 : profile.level - 1);
  else if (/\bi(?:'m| am) (?:an? )?intermediate/.test(q)) p.level = 2;
  else if (/\bi(?:'m| am) (?:an? )?advanced/.test(q)) p.level = 3;
  else if (/too easy|make it harder/.test(q)) p.level = Math.min(3, profile.level + 1);

  const kcal = q.match(/\b(\d{3,4})\s*(?:k?cals?|calories)\b/);
  if (kcal) change.kcal = Number(kcal[1]);
  const protein = q.match(/\b(\d{2,3})\s*g(?:rams?)?(?: of)? protein/);
  if (protein) change.proteinG = Number(protein[1]);

  if (Object.keys(p).length) change.profile = p;
  return { change, notes };
}

function progressText(ctx: CoachContext): string {
  const { progress: p, state } = ctx;
  if (!p.exercises.length)
    return 'There are no AI Form Coach sets in your log yet, so I cannot judge progress. Record a few squats, push-ups or curls on the AI Form Coach page and ask me again.';
  const lines = [
    `You logged ${p.setsThisWeek} set${p.setsThisWeek === 1 ? '' : 's'} on ${p.trainingDaysThisWeek} day${p.trainingDaysThisWeek === 1 ? '' : 's'} in the last 7 days, against ${p.setsLastWeek} the week before. Your plan has ${state.profile.trainingDays} training days.`, '',
  ];
  for (const e of p.exercises) {
    const trend = e.formTrend === null ? '' : e.formTrend > 2 ? `, form up ${e.formTrend} points` : e.formTrend < -2 ? `, form down ${-e.formTrend} points` : ', form steady';
    lines.push(`- ${e.name}: last ${e.lastReps} reps at ${e.lastForm}/100, best ${e.bestReps}${trend}. Next set: ${e.nextReps} reps, because ${e.nextReason}.`);
  }
  if (p.weightTrend) lines.push('', `Your weight ${weightPhrase(p.weightTrend.weeklyPct)} over ${p.weightTrend.days} days, worked out from your BMI sessions.`);
  return lines.join('\n');
}

const FORM_TIPS: Record<string, string> = {
  squat: 'Set your feet shoulder-width apart, sit back and down, and keep your chest up and your knees in line with your toes. Go down for about two seconds and stop at a depth you can control.',
  pushup: 'Keep one straight line from head to heels, squeeze your glutes so your hips do not sag, and lower until your elbows are at about 90 degrees. Use an incline if you cannot reach that depth.',
  curl: 'Pin your elbows to your sides, avoid swinging your body, straighten your arm fully at the bottom and lower for about two seconds.',
};

export function localReply(message: string, ctx: CoachContext): CoachReply {
  const q = message.toLowerCase().replace(/’/g, "'");
  const { state, body, progress, today } = ctx;

  const { change, notes } = readChange(q, state.profile);
  if (Object.keys(change).length) {
    const result = ctx.propose(change);
    if (!result.ok) {
      const range = change.kcal && body ? ` I can set anything from ${kcalRange(body).min} to ${kcalRange(body).max} kcal, and ${goalKcal(body, state.profile.goal)} kcal fits your goal.` : '';
      return { text: `I have not changed your plan. ${result.errors.join(' ')}${range}` };
    }
    return {
      text: ['Here is how I would change your plan. Nothing is saved until you press Apply.', ...notes].join('\n\n'),
      draft: result.draft,
    };
  }

  if (/protein/.test(q) && /more|higher|increase|raise/.test(q) && state.plan.diet) {
    const now = Math.max(state.plan.diet.proteinG, mealTotals(state.plan.diet.meals).protein);
    const max = Math.floor((state.plan.diet.kcal * 0.35) / 4);
    for (const target of [now + 30, now + 20, now + 10]) {
      const result = ctx.propose({ proteinG: Math.min(target, max) });
      if (result.ok) return { text: 'I swapped in foods with more protein and kept your calories the same.', draft: result.draft };
    }
    return { text: `Your meals already have about ${now} g of protein. I cannot go meaningfully higher with your calories and food choices, and I stop at 35% of calories (${max} g).` };
  }

  if (/(?:adjust|update|adapt|review|change|improve|progress) (?:my |the )?(?:plan|week|workout|diet|training)|what should (?:i )?change|based on my (?:log|workout|progress)/.test(q)) {
    const { change: c, reasons } = adaptToLogs(state, progress, body, ctx.bodyIsNewer);
    if (!Object.keys(c).length)
      return { text: `Your plan already matches your logs, so I would not change it yet.\n\n${progressText(ctx)}` };
    const result = ctx.propose(c);
    if (!result.ok) return { text: `I found something to change, but it did not pass the safety checks. ${result.errors.join(' ')}` };
    return { text: `I compared your plan with your logs:\n\n${reasons.map((r) => `- ${r}`).join('\n')}`, draft: result.draft };
  }

  for (const [id, re] of [['squat', /squat/], ['pushup', /push[- ]?ups?/], ['curl', /curls?\b/]] as const) {
    if (!re.test(q) || !/form|how|fix|improve|better|tip|technique|wrong/.test(q)) continue;
    const e = progress.exercises.find((x) => x.exercise === id);
    const own = e ? `\n\nYour last session averaged ${e.lastForm}/100${e.topIssue ? `, and the cue that came up most was "${e.topIssue}"` : ''}. Aim for ${e.nextReps} reps next, because ${e.nextReason}.` : '';
    return { text: FORM_TIPS[id] + own };
  }

  if (/\beat\b|meals?\b|food|diet|breakfast|lunch|dinner|snack|calorie|macros?\b|protein/.test(q)) {
    const d = state.plan.diet;
    if (!d) return { text: 'I need your BMR to plan meals. Run the C app once, enter your profile, then choose Save & Quit. Your diet plan will appear here.' };
    const t = mealTotals(d.meals);
    return { text: `Your target is ${d.kcal} kcal with at least ${d.proteinG} g of protein. Your meals add up to ${t.kcal} kcal and ${t.protein} g.\n\n${MEALS.map((m) => `- ${m}: ${d.meals[m].map(formatFood).join(', ')}`).join('\n')}` };
  }

  if (/how am i|progress|doing|stats|summary|history|result|trend/.test(q)) return { text: progressText(ctx) };

  if (/today|tomorrow|workout|train|exercise|session|plan|week/.test(q)) {
    const i = (DAYS.indexOf(today) + (/tomorrow/.test(q) ? 1 : 0)) % 7;
    const d = state.plan.week[i];
    const cues = d.exercises.flatMap((x) => {
      const e = progress.exercises.find((y) => y.exercise === x.exercise);
      return e?.topIssue ? [`- ${e.name}: watch "${e.topIssue}", your most common cue.`] : [];
    });
    return { text: [`${d.day} is ${formatDay(d)}.`, cues.join('\n')].filter(Boolean).join('\n\n') };
  }

  return {
    text: 'I am running in built-in mode, so I only understand certain questions. Try:\n\n- How am I doing?\n- Adjust my plan\n- What should I do today?\n- My knee hurts\n- I am vegetarian\n- I can only train 3 days a week\n- Give me more protein',
  };
}
