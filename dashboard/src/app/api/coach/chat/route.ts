/*
 * Athletic Assistant XR — Coach Chat API
 * POST /api/coach/chat → streams the answer as one JSON event per line.
 * Uses Claude when it is configured, and the built-in coach otherwise or
 * when Claude cannot be reached.
 */

import { NextResponse } from 'next/server';
import { z } from 'zod';
import { claudeEnabled, claudeReply, describeClaudeError } from '@/lib/coach/claudeCoach';
import type { ChatEvent, CoachReply } from '@/lib/coach/context';
import { localReply, urgentReply } from '@/lib/coach/localCoach';
import { readJson } from '@/lib/coach/request';
import { loadContext, saveExchange } from '@/lib/coach/store';
import { getWorkouts } from '@/lib/workouts';

export const dynamic = 'force-dynamic';

const Question = z.object({ user: z.string().max(80), message: z.string().trim().min(1).max(2000) });

export async function POST(request: Request) {
  const body = Question.safeParse(await readJson(request));
  if (!body.success) return NextResponse.json({ error: 'Send a message of up to 2000 characters' }, { status: 400 });
  const { user, message } = body.data;

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (e: ChatEvent) => {
        if (!request.signal.aborted) controller.enqueue(encoder.encode(JSON.stringify(e) + '\n'));
      };
      try {
        const ctx = await loadContext(user);
        const urgent = urgentReply(message);
        let reply: CoachReply | null = urgent ? { text: urgent } : null;
        let notice: string | undefined;

        if (!reply && claudeEnabled()) {
          try {
            const mine = getWorkouts().filter((w) => w.userName.trim().toLowerCase() === ctx.userName.trim().toLowerCase());
            reply = await claudeReply(message, ctx, mine, {
              text: (text) => send({ type: 'text', text }),
              status: (text) => send({ type: 'status', text }),
            }, request.signal);
          } catch (error) {
            if (request.signal.aborted) return;
            console.error('Claude coach failed, using the built-in coach:', error);
            notice = `The built-in coach answered this one, because ${describeClaudeError(error)}.`;
            send({ type: 'reset' });
          }
        }
        reply ??= localReply(message, ctx);
        send({ type: 'done', view: await saveExchange(ctx.userName, message, reply.text, reply.draft), notice });
      } catch (error) {
        console.error('Coach chat failed:', error);
        send({ type: 'error', text: 'Something went wrong and your message was not saved. Please try again.' });
      } finally {
        if (!request.signal.aborted) controller.close();
      }
    },
  });
  return new Response(stream, { headers: { 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-store' } });
}
