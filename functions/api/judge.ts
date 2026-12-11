// POST /api/judge  { token, i, guess }  ->  { tier, points, note, answer }
import { LIMITS, normalise, ROUND_SIZE, TIERS } from '../../src/shared/game';
import { cleanText, json, readJson, visitorOf, type Env } from '../../server/env';
import { judgeGuess } from '../../server/judge';
import { allow, costMicroUsd, reserve, settle } from '../../server/limits';
import { unseal } from '../../server/seal';

const SAME_NOTES = [
  'Word for word. Incroyable.',
  'Not a letter out of place. Bravo.',
  'You read that straight off their mind.',
];
const BLANK_NOTES = ['The clock won that one.', 'Silence is a bold strategy.', 'Nothing? Next one, mon ami.'];

const pick = (xs: string[]) => xs[Math.floor(Math.random() * xs.length)];

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  if (!env.SEAL_KEY) return json({ error: 'Scoring is not set up on this server.' }, 503);
  const body = await readJson(request, 4_000);
  const i = Number(body?.i);
  if (typeof body?.token !== 'string' || !Number.isInteger(i) || i < 0 || i >= ROUND_SIZE) {
    return json({ error: 'That guess was malformed.' }, 400);
  }
  const guess = cleanText(body.guess ?? '', LIMITS.answer);
  if (guess === null) return json({ error: `Keep guesses under ${LIMITS.answer} characters.` }, 400);

  const opened = await unseal(env.SEAL_KEY, body.token);
  if (!opened) return json({ error: 'This game link is broken or was changed. Ask for a new one.' }, 400);
  const { game, answers } = opened;
  const answer = answers[i];

  if (!guess) return json({ tier: 'zut', points: 0, note: pick(BLANK_NOTES), answer });
  if (normalise(guess) && normalise(guess) === normalise(answer)) {
    return json({ tier: 'same', points: TIERS.same.points, note: pick(SAME_NOTES), answer });
  }

  if (!allow(visitorOf(request), 'judge', 30, 60_000)) {
    return json({ error: 'Too many guesses in a minute. Wait a moment, then try again.' }, 429);
  }
  // Fail closed: without the meter there is no spending cap, so no model call.
  if (!env.DB || !env.LUMINAL_API_KEY) {
    return json({ error: 'capped', message: 'Scoring is offline right now.', answer }, 503);
  }
  if (!(await reserve(env.DB))) {
    return json({ error: 'capped', message: 'Today’s scoring limit is used up. It resets at midnight UTC.', answer }, 503);
  }

  try {
    const v = await judgeGuess(env, {
      question: game.q[i],
      answer,
      guess,
      answerer: game.a,
      guesser: game.b,
    });
    await settle(env.DB, costMicroUsd(v.usage));
    return json({ tier: v.tier, points: TIERS[v.tier].points, note: v.note, answer });
  } catch (e) {
    await settle(env.DB, 0).catch(() => {});
    console.log('judge failed', e instanceof Error ? e.message : e);
    return json({ error: 'The judge didn’t answer. Try again.' }, 502);
  }
};
