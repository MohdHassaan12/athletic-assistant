/*
 * Athletic Assistant XR — Coach API
 * GET  /api/coach?user=  → plan, chat and pending change for one athlete
 * POST /api/coach        → apply, dismiss, undo or clear
 */

import { NextResponse } from 'next/server';
import { z } from 'zod';
import { loadContext, runAction, toView } from '@/lib/coach/store';
import { readJson } from '@/lib/coach/request';

export const dynamic = 'force-dynamic';

const Action = z.object({
  user: z.string().max(80),
  action: z.enum(['apply', 'dismiss', 'undo', 'clear']),
  proposalId: z.string().optional(),
});

export async function GET(request: Request) {
  return NextResponse.json(toView(await loadContext(new URL(request.url).searchParams.get('user'))));
}

export async function POST(request: Request) {
  const body = Action.safeParse(await readJson(request));
  if (!body.success) return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
  try {
    const view = await runAction(body.data.user, body.data.action, body.data.proposalId);
    return view ? NextResponse.json(view)
      : NextResponse.json({ error: 'That suggestion is no longer current. Reload the page.' }, { status: 409 });
  } catch (error) {
    console.error('Coach action failed:', error);
    return NextResponse.json({ error: 'Could not save the plan' }, { status: 500 });
  }
}
