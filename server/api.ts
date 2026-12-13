// The game's API, shared by the Pages Functions in /functions/api.
// Every call is a POST with a JSON body, so couple keys never appear in URLs or logs.

import { LIMITS, normalise, ROUND_SIZE, TIERS, type TierKey } from '../src/shared/game';
import { phrase, pickRound, QUESTION_BY_ID } from '../src/shared/questions';
import { cleanText, json, readJson, visitorOf, type Env } from './env';
import { formatContext, judgeGuess } from './judge';
import { cleanPart, SELF_FIELDS, US_FIELDS } from '../src/shared/couple';
import { allow, costMicroUsd, meterFull, reserve, settle } from './limits';
import {
  aadAnswers,
  aadGuess,
  answeredBy,
  createCouple,
  createRound,
  forget,
  getCouple,
  getMap,
  guessesFor,
  isComplete,
  normaliseKey,
  open,
  readAnswers,
  rounds,
  saveMapPart,
  saveAnswers,
  saveGuess,
  seal,
  touch,
  updateGuess,
  type Couple,
  type GuessRow,
  type Round,
} from './store';

type Who = 0 | 1;
const other = (w: Who): Who => (w === 0 ? 1 : 0);

class Fail extends Error {
  constructor(public status: number, message: string, public extra: Record<string, unknown> = {}) {
    super(message);
  }
}

function needDb(env: Env): D1Database {
  if (!env.DB || !env.SEAL_KEY) throw new Fail(503, 'The game’s storage isn’t set up on this server.');
  return env.DB;
}

async function load(env: Env, request: Request, body: any): Promise<{ db: D1Database; couple: Couple; who: Who }> {
  const db = needDb(env);
  const visitor = visitorOf(request);
  if (!allow(visitor, 'lookup', 90, 60_000)) throw new Fail(429, 'Too many requests. Wait a moment.');
  const key = normaliseKey(body?.key);
  const who = body?.who === 1 ? 1 : body?.who === 0 ? 0 : null;
  if (!key || who === null) throw new Fail(400, 'That couple key doesn’t look right. It has eight letters and numbers.');
  const couple = await getCouple(db, key);
  if (!couple) {
    // Slow down anyone trying keys at random.
    if (!allow(visitor, 'miss', 12, 600_000)) throw new Fail(429, 'Too many wrong keys. Try again in a few minutes.');
    throw new Fail(404, 'No couple has that key. Check it with your person.');
  }
  await touch(db, key);
  return { db, couple, who };
}

const names = (c: Couple): [string, string] => [c.name0, c.name1];

// ---------- state ----------

export interface Mine {
  i: number;
  guess: string;
  tier: TierKey;
  points: number;
  note: string;
  answer: string;
  /** The answerer's "because", if they gave one. */
  why: string;
  /** False when the judge said the call turned on a private meaning. */
  sure: boolean;
  /** The judge's tier, when the answerer later raised it. */
  judged?: TierKey;
}

interface SealedGuess {
  guess: string;
  note: string;
  answer: string;
  why?: string;
  sure?: boolean;
  judged?: TierKey;
}

async function roundState(env: Env, couple: Couple, who: Who, round: Round) {
  const db = env.DB!;
  const [n0, n1] = names(couple);
  const me = who === 0 ? n0 : n1;
  const them = who === 0 ? n1 : n0;
  const ans = await answeredBy(db, round.id);
  const gs = await guessesFor(db, round.id);
  const answered: [boolean, boolean] = [ans.some((a) => a.who === 0), ans.some((a) => a.who === 1)];
  const count = (w: Who) => gs.filter((g) => g.who === w).length;
  const guessed: [number, number] = [count(0), count(1)];
  const complete = isComplete(ans.length, gs);

  const qs = round.qids.map((id) => QUESTION_BY_ID.get(id)!).filter(Boolean);
  const questions = qs.map((q) => ({
    id: q.id,
    slot: q.slot,
    kind: q.kind,
    ask: phrase(q, them), // how it is put to me
    theirs: phrase(q, me), // how it was put to my partner
  }));

  const openGuess = async (g: GuessRow): Promise<Mine> => {
    const d = await open<SealedGuess>(env.SEAL_KEY, g.data, aadGuess(round.id, g.who, g.i));
    return {
      i: g.i,
      guess: d.guess,
      note: d.note,
      answer: d.answer,
      why: d.why ?? '',
      sure: d.sure !== false,
      ...(d.judged ? { judged: d.judged } : {}),
      tier: g.tier as TierKey,
      points: g.points,
    };
  };

  const mine: Mine[] = [];
  for (const g of gs.filter((x) => x.who === who)) mine.push(await openGuess(g));

  let phase: 'answer' | 'waitAnswers' | 'guess' | 'waitGuesses' | 'done';
  if (!answered[who]) phase = 'answer';
  else if (!answered[other(who)]) phase = 'waitAnswers';
  else if (guessed[who] < ROUND_SIZE) phase = 'guess';
  else if (!complete) phase = 'waitGuesses';
  else phase = 'done';

  let final: unknown = null;
  if (complete) {
    const answers: string[][] = [[], []];
    const whys: string[][] = [[], []];
    for (const a of ans) {
      const r = readAnswers(await open<unknown>(env.SEAL_KEY, a.data, aadAnswers(round.id, a.who)));
      answers[a.who] = r.a;
      whys[a.who] = r.w;
    }
    const guesses: Mine[][] = [[], []];
    for (const g of gs) guesses[g.who].push(await openGuess(g));
    final = { answers, whys, guesses, scores: [0, 1].map((w) => guesses[w].reduce((s, g) => s + g.points, 0)) };
  }

  return { id: round.id, n: round.n, questions, answered, guessed, phase, mine, final };
}

async function state(env: Env, couple: Couple, who: Who) {
  const db = env.DB!;
  const all = await rounds(db, couple.key);
  const history: { n: number; scores: [number, number] }[] = [];
  if (all.length > 1) {
    const res = await db
      .prepare(
        `SELECT g.round AS round, g.who AS who, SUM(g.points) AS pts, COUNT(*) AS c FROM guesses g
         JOIN rounds r ON r.id = g.round WHERE r.couple = ?1 GROUP BY g.round, g.who`,
      )
      .bind(couple.key)
      .all();
    const rows = (res.results ?? []) as { round: string; who: number; pts: number; c: number }[];
    for (const r of all.slice(0, -1)) {
      const a = rows.find((x) => x.round === r.id && x.who === 0);
      const b = rows.find((x) => x.round === r.id && x.who === 1);
      if (a?.c === ROUND_SIZE && b?.c === ROUND_SIZE) history.push({ n: r.n, scores: [a.pts, b.pts] });
    }
  }
  const latest = all[all.length - 1];
  const round = latest ? await roundState(env, couple, who, latest) : null;
  if (round?.phase === 'done') history.push({ n: round.n, scores: (round.final as any).scores });
  const map = await getMap(db, env.SEAL_KEY, couple.key);
  return { key: couple.key, names: names(couple), who, round, history, map };
}

// ---------- handlers ----------

async function handle(request: Request, fn: (body: any) => Promise<Response>): Promise<Response> {
  try {
    const body = await readJson(request);
    if (body === null) return json({ error: 'That request was malformed.' }, 400);
    return await fn(body);
  } catch (e) {
    if (e instanceof Fail) return json({ error: e.message, ...e.extra }, e.status);
    console.log('api error', e instanceof Error ? e.message : e);
    return json({ error: 'Something went wrong on the server. Try again.' }, 500);
  }
}

/** POST /api/couple { a, b } — link two people; returns their key. */
export function createHandler(request: Request, env: Env) {
  return handle(request, async (body) => {
    const db = needDb(env);
    if (!allow(visitorOf(request), 'create', 10, 600_000)) throw new Fail(429, 'Too many new couples from here. Try again later.');
    const a = cleanText(body.a, LIMITS.name);
    const b = cleanText(body.b, LIMITS.name);
    if (!a || !b) throw new Fail(400, 'Both names are needed.');
    if (a.toLowerCase() === b.toLowerCase()) throw new Fail(400, 'Use two different names so you can tell who said what.');
    const couple = await createCouple(db, a, b);
    return json(await state(env, couple, 0));
  });
}

/** POST /api/state { key, who } */
export function stateHandler(request: Request, env: Env) {
  return handle(request, async (body) => {
    const { couple, who } = await load(env, request, body);
    return json(await state(env, couple, who));
  });
}

/** POST /api/round { key, who, fresh? } — start the next round. */
export function roundHandler(request: Request, env: Env) {
  return handle(request, async (body) => {
    const { db, couple, who } = await load(env, request, body);
    const all = await rounds(db, couple.key);
    const latest = all[all.length - 1];
    if (latest) {
      const ans = await answeredBy(db, latest.id);
      const gs = await guessesFor(db, latest.id);
      const finished = isComplete(ans.length, gs);
      // An unfinished round can be replaced only before anyone has guessed, and only on purpose.
      if (!finished && !(body.fresh === true && gs.length === 0)) return json(await state(env, couple, who));
    }
    const used = new Set(all.flatMap((r) => r.qids));
    await createRound(db, couple.key, (latest?.n ?? 0) + 1, pickRound(used));
    return json(await state(env, couple, who));
  });
}

/** POST /api/answers { key, who, round, answers[7] } */
export function answersHandler(request: Request, env: Env) {
  return handle(request, async (body) => {
    const { db, couple, who } = await load(env, request, body);
    const all = await rounds(db, couple.key);
    const latest = all[all.length - 1];
    if (!latest || latest.id !== body.round) throw new Fail(409, 'This round has moved on. Reload to see the current one.');
    if (!Array.isArray(body.answers) || body.answers.length !== ROUND_SIZE) throw new Fail(400, `A round has ${ROUND_SIZE} answers.`);
    const answers = body.answers.map((x: unknown) => cleanText(x, LIMITS.answer));
    if (answers.some((x: string | null) => !x)) throw new Fail(400, 'Every question needs an answer.');
    // Optional "because" for each answer: the judge reads it, and it's shown on the reveal.
    const rawWhys: unknown[] = Array.isArray(body.whys) ? body.whys : [];
    const whys = answers.map((_: string, i: number) => cleanText(rawWhys[i] ?? '', LIMITS.answer) ?? '');
    await saveAnswers(db, latest.id, who, await seal(env.SEAL_KEY, { a: answers, w: whys }, aadAnswers(latest.id, who)));
    return json(await state(env, couple, who));
  });
}

const SAME_NOTES = ['Word for word. Incroyable.', 'Not a letter out of place.', 'Straight out of their head.'];
const BLANK_NOTES = ['The clock won that one.', 'Silence is a bold strategy.', 'Nothing? Next one, mon ami.'];
const pick = (xs: string[]) => xs[Math.floor(Math.random() * xs.length)];

/** POST /api/guess { key, who, round, i, guess, self? } — guess the partner's answer i. */
export function guessHandler(request: Request, env: Env) {
  return handle(request, async (body) => {
    const { db, couple, who } = await load(env, request, body);
    const all = await rounds(db, couple.key);
    const round = all[all.length - 1];
    if (!round || round.id !== body.round) throw new Fail(409, 'This round has moved on. Reload to see the current one.');
    const ans = await answeredBy(db, round.id);
    if (ans.length < 2) throw new Fail(409, 'You can guess once you’ve both answered.');
    const gs = await guessesFor(db, round.id);
    const done = gs.filter((g) => g.who === who).length;
    const i = Number(body.i);
    if (i !== done) throw new Fail(409, 'That question was already guessed.');
    const guess = cleanText(body.guess ?? '', LIMITS.answer);
    if (guess === null) throw new Fail(400, `Keep guesses under ${LIMITS.answer} characters.`);

    const partner = other(who);
    const theirs = ans.find((a) => a.who === partner)!;
    const theirAnswers = readAnswers(await open<unknown>(env.SEAL_KEY, theirs.data, aadAnswers(round.id, partner)));
    const answer = theirAnswers.a[i];
    const why = theirAnswers.w[i] ?? '';
    const q = QUESTION_BY_ID.get(round.qids[i])!;
    const [n0, n1] = names(couple);
    const guesser = who === 0 ? n0 : n1;
    const answerer = who === 0 ? n1 : n0;

    let tier: TierKey;
    let note: string;
    let sure = true;
    const self = typeof body.self === 'string' ? (body.self as TierKey) : null;

    if (!guess) {
      tier = 'zut';
      note = pick(BLANK_NOTES);
    } else if (normalise(guess) && normalise(guess) === normalise(answer)) {
      tier = 'same';
      note = pick(SAME_NOTES);
    } else if (self) {
      // Self-scoring is only for when the judge is paused for the day.
      if (!(self in TIERS) || self === 'zut' || !(await meterFull(db))) throw new Fail(400, 'The judge is available; let it score this one.');
      tier = self;
      note = '';
    } else {
      if (!allow(visitorOf(request), 'judge', 40, 60_000)) throw new Fail(429, 'Too many guesses in a minute. Wait a moment, then try again.');
      if (!env.LUMINAL_API_KEY || !(await reserve(db))) {
        throw new Fail(503, 'Today’s scoring limit is used up. Score this one together; it resets at midnight UTC.', { capped: true, answer, why });
      }
      try {
        const map = await getMap(db, env.SEAL_KEY, couple.key);
        const context = formatContext(map, names(couple));
        const v = await judgeGuess(env, { question: phrase(q, guesser), kind: q.kind, answer, why, guess, answerer, guesser, context });
        await settle(db, costMicroUsd(v.usage));
        tier = v.tier;
        note = v.note;
        sure = v.sure;
      } catch (e) {
        await settle(db, 0).catch(() => {});
        console.log('judge failed', e instanceof Error ? e.message : e);
        throw new Fail(502, 'The judge didn’t answer. Try again.');
      }
    }

    const points = TIERS[tier].points;
    const sealed: SealedGuess = { guess, note, answer, why, sure };
    const data = await seal(env.SEAL_KEY, sealed, aadGuess(round.id, who, i));
    if (!(await saveGuess(db, round.id, who, i, data, tier, points))) throw new Fail(409, 'That question was already guessed.');
    return json({ result: { i, guess, tier, points, note, answer, why, sure }, state: await state(env, couple, who) });
  });
}

/** POST /api/forget { key, who } — delete the couple and everything about it. */
export function forgetHandler(request: Request, env: Env) {
  return handle(request, async (body) => {
    const { db, couple } = await load(env, request, body);
    await forget(db, couple.key);
    return json({ ok: true });
  });
}

/**
 * POST /api/bump { key, who, round, i, tier } — the answerer raises the score of
 * their partner's guess on their answer i. The person whose answer it is knows best
 * what was close (State College vs Bangalore). Raise only, never lower, latest round only.
 */
export function bumpHandler(request: Request, env: Env) {
  return handle(request, async (body) => {
    const { db, couple, who } = await load(env, request, body);
    const all = await rounds(db, couple.key);
    const round = all[all.length - 1];
    if (!round || round.id !== body.round) throw new Fail(409, 'Only the latest round can be changed.');
    const guesser = other(who);
    const i = Number(body.i);
    const row = (await guessesFor(db, round.id)).find((g) => g.who === guesser && g.i === i);
    if (!row) throw new Fail(409, 'That answer hasn’t been guessed yet.');
    const tier = String(body.tier) as TierKey;
    if (!(tier in TIERS) || tier === 'zut') throw new Fail(400, 'Pick how close it was.');
    const from = row.tier as TierKey;
    if (from === 'zut') throw new Fail(400, 'There was no guess to raise.');
    if (TIERS[tier].points <= TIERS[from].points) throw new Fail(400, 'You can only raise a score.');
    const d = await open<SealedGuess>(env.SEAL_KEY, row.data, aadGuess(round.id, guesser, i));
    const sealed: SealedGuess = { ...d, judged: d.judged ?? from };
    await updateGuess(db, round.id, guesser, i, await seal(env.SEAL_KEY, sealed, aadGuess(round.id, guesser, i)), tier, TIERS[tier].points);
    return json(await state(env, couple, who));
  });
}

/**
 * POST /api/map { key, who, self?, us? } — save my part of the couple map and/or the
 * shared part. Both partners can read the whole map (it's shown to both); each writes
 * their own part, and either can write the shared part. Returns the state.
 */
export function mapHandler(request: Request, env: Env) {
  return handle(request, async (body) => {
    const { db, couple, who } = await load(env, request, body);
    if (!allow(visitorOf(request), 'map', 30, 60_000)) throw new Fail(429, 'Too many saves. Wait a moment.');
    if (body.self !== undefined) await saveMapPart(db, env.SEAL_KEY, couple.key, who === 0 ? '0' : '1', cleanPart(body.self, SELF_FIELDS));
    if (body.us !== undefined) await saveMapPart(db, env.SEAL_KEY, couple.key, 'us', cleanPart(body.us, US_FIELDS));
    return json(await state(env, couple, who));
  });
}
