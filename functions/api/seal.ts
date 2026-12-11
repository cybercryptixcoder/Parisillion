// POST /api/seal  { a, b, q[7], answers[7] }  ->  { token }
import { LIMITS, ROUND_SIZE } from '../../src/shared/game';
import { cleanText, json, readJson, visitorOf, type Env } from '../../server/env';
import { allow } from '../../server/limits';
import { seal } from '../../server/seal';

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  if (!env.SEAL_KEY) return json({ error: 'Locking is not set up on this server.' }, 503);
  if (!allow(visitorOf(request), 'seal', 20, 60_000)) {
    return json({ error: 'Too many games locked in a minute. Wait a moment and try again.' }, 429);
  }
  const body = await readJson(request);
  const a = cleanText(body?.a, LIMITS.name);
  const b = cleanText(body?.b, LIMITS.name);
  if (!a || !b) return json({ error: 'Both names are needed.' }, 400);
  if (!Array.isArray(body.q) || !Array.isArray(body.answers)) return json({ error: 'Questions and answers are missing.' }, 400);
  if (body.q.length !== ROUND_SIZE || body.answers.length !== ROUND_SIZE) {
    return json({ error: `A game has ${ROUND_SIZE} questions.` }, 400);
  }
  const q = body.q.map((x: unknown) => cleanText(x, LIMITS.question));
  const answers = body.answers.map((x: unknown) => cleanText(x, LIMITS.answer));
  if (q.some((x: string | null) => !x)) return json({ error: 'A question is empty or too long.' }, 400);
  if (answers.some((x: string | null) => !x)) return json({ error: 'Every question needs an answer.' }, 400);

  const token = await seal(env.SEAL_KEY, { v: 1, a, b, q }, answers);
  return json({ token });
};
