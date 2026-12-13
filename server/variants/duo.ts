// Duo (IDEATION.md §6): the classic game, played at once. Each player answers 5
// questions about themselves and guesses their person's answers on the same
// screens. The AI judge makes a first call on each guess; the person whose answer
// it is has the final say. Names never reach the model: it sees two stand-in names.

import { DUO_MAX, DUO_Q, DUO_RULABLE, DUO_WAIT_FOR_CALLS, DUO_WHY_MAX } from '../../src/shared/duo';
import { LIMITS } from '../../src/shared/game';
import { phrase, pickRound, QUESTION_BY_ID } from '../../src/shared/questions';
import { metresFor, ratingLine, TIERS, type TierKey } from '../../src/shared/variants';
import { json } from '../env';
import { formatContext, judgeGuess } from '../judge';
import { allow, costMicroUsd, reserve, settle as settleMeter } from '../limits';
import { getMap } from '../store';
import { Fail, getState, loadCouple, other, updateState, type Ctx, type Who } from './kit';
import { register } from './router';

const V = 'duo';
const USED_KEEP = 70;
// The model never sees the couple's names (IDEATION.md §4). Stand-in names read
// better than "Partner A/B", which the model shortens to "A" in its notes.
const ANON: [string, string] = ['Avery', 'Rowan'];
const JUDGE_LOCK_MS = 90_000;
/** Luminal answers 429 to ten calls at once, so the judge runs a few at a time. */
const JUDGE_PARALLEL = 3;

interface Play {
  answers: string[];
  guesses: string[];
  whys: string[];
}
interface Judged {
  tier: Exclude<TierKey, 'zut'> | null;
  note: string;
  sure: boolean;
}
interface Round {
  id: string;
  n: number;
  created: number;
  qids: string[];
  moves: [Play | null, Play | null];
  /** Index a*5+i: the guess about answerer a's answer to question i. */
  judged: Judged[] | null;
  judgedAt?: number;
  judging?: number;
  verdicts: [TierKey[] | null, TierKey[] | null];
  /** Calls a player didn't make, filled from the AI after the wait. */
  autoCalls?: [boolean, boolean];
  scored?: { total: number; metres: number; by: [number, number] };
}
interface History {
  rounds: { id: string; n: number; total: number; metres: number; at: number }[];
}

const idx = (answerer: Who, i: number) => answerer * DUO_Q + i;

function pickQuestions(used: Set<string>): string[] {
  const seven = pickRound(used);
  const us = seven.find((id) => QUESTION_BY_ID.get(id)?.slot === 'us');
  const shuffled = seven.slice().sort(() => Math.random() - 0.5).slice(0, DUO_Q);
  if (us && !shuffled.includes(us)) shuffled[DUO_Q - 1] = us;
  return shuffled;
}

const clip = (s: unknown, max: number) => (typeof s === 'string' ? s.replace(/\s+/g, ' ').trim().slice(0, max) : '');

/** Final tier of one guess: the answerer's call, zut for an empty guess. */
function finalTier(r: Round, answerer: Who, i: number): TierKey {
  const guess = r.moves[other(answerer)]?.guesses[i] ?? '';
  if (!guess) return 'zut';
  return r.verdicts[answerer]?.[i] ?? r.judged?.[idx(answerer, i)]?.tier ?? 'far';
}

function score(r: Round): Round['scored'] {
  const by: [number, number] = [0, 0]; // points earned by each guesser
  for (const a of [0, 1] as Who[]) for (let i = 0; i < DUO_Q; i++) by[other(a)] += TIERS[finalTier(r, a, i)].points;
  const total = by[0] + by[1];
  return { total, metres: metresFor(total, DUO_MAX), by };
}

// ---------- judging (once both have played) ----------

async function judgeAll(ctx: Ctx, r: Round): Promise<Judged[]> {
  const map = await getMap(ctx.db, ctx.env.SEAL_KEY, ctx.couple.key).catch(() => null);
  const context = formatContext(map, ANON);
  const jobs: (() => Promise<Judged>)[] = [];
  for (const a of [0, 1] as Who[])
    for (let i = 0; i < DUO_Q; i++) {
      const q = QUESTION_BY_ID.get(r.qids[i])!;
      const answer = r.moves[a]!.answers[i];
      const why = r.moves[a]!.whys[i];
      const guess = r.moves[other(a)]!.guesses[i];
      jobs.push(async (): Promise<Judged> => {
        if (!guess) return { tier: null, note: '', sure: true };
        if (!ctx.env.LUMINAL_API_KEY || !(await reserve(ctx.db))) return { tier: null, note: '', sure: false };
        try {
          const v = await judgeGuess(ctx.env, { question: phrase(q, ANON[other(a)]), kind: q.kind, answer, why, guess, answerer: ANON[a], guesser: ANON[other(a)], context });
          await settleMeter(ctx.db, costMicroUsd(v.usage));
          return { tier: v.tier, note: v.note, sure: v.sure };
        } catch (e) {
          await settleMeter(ctx.db, 0).catch(() => {});
          console.log('duo judge failed', e instanceof Error ? e.message : e);
          return { tier: null, note: '', sure: false };
        }
      });
    }
  const out: Judged[] = new Array(jobs.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: JUDGE_PARALLEL }, async () => {
      while (next < jobs.length) {
        const k = next++;
        out[k] = await jobs[k]();
      }
    }),
  );
  // A busy judge (429) gets one slower second pass before a row falls back to taps.
  for (let k = 0; k < jobs.length; k++)
    if (out[k].tier === null && !out[k].sure) {
      await new Promise((r) => setTimeout(r, 1500));
      out[k] = await jobs[k]();
    }
  return out;
}

/** Judges the round if both have played and nobody else is judging it. */
async function settle(ctx: Ctx, r: Round): Promise<Round> {
  if (!r.moves[0] || !r.moves[1] || r.judged) return r;
  const now = Date.now();
  let mine = false;
  r = await updateState<Round>(ctx, V, 'round', (cur) => {
    if (!cur || cur.id !== r.id || cur.judged) return cur!;
    if (cur.judging && now - cur.judging < JUDGE_LOCK_MS) return cur;
    mine = true;
    return { ...cur, judging: now };
  });
  if (!mine) return r;
  const judged = await judgeAll(ctx, r);
  return updateState<Round>(ctx, V, 'round', (cur) => {
    if (!cur || cur.id !== r.id || cur.judged) return cur!;
    return { ...cur, judged, judgedAt: Date.now(), judging: undefined };
  });
}

async function finishHistory(ctx: Ctx, r: Round) {
  if (!r.scored) return;
  await updateState<History>(ctx, V, 'history', (h) => {
    const rounds = h?.rounds ?? [];
    if (rounds.some((x) => x.id === r.id)) return h!;
    return { rounds: [...rounds, { id: r.id, n: r.n, total: r.scored!.total, metres: r.scored!.metres, at: Date.now() }].slice(-50) };
  });
}

// ---------- the view each phone gets ----------

/** Puts the couple's names back into a judge note (the model only saw the stand-ins). */
const named = (ctx: Ctx, note: string) => note.replace(/\bAvery\b/g, ctx.names[0]).replace(/\bRowan\b/g, ctx.names[1]);

function phaseOf(r: Round) {
  if (!r.moves[0] || !r.moves[1]) return 'play';
  if (!r.judged) return 'judging';
  if (!r.verdicts[0] || !r.verdicts[1]) return 'rule';
  return 'done';
}

function view(ctx: Ctx, r: Round | null, h: History | null) {
  const best = Math.max(0, ...(h?.rounds ?? []).map((x) => x.metres));
  const last = h?.rounds.at(-1) ?? null;
  const base = { names: ctx.names, who: ctx.who, best, last: last ? { n: last.n, metres: last.metres } : null };
  if (!r) return { ...base, round: null };
  const w = ctx.who;
  const o = other(w);
  const phase = phaseOf(r);
  const open = phase !== 'play';
  const questions = r.qids.map((id) => {
    const q = QUESTION_BY_ID.get(id)!;
    // Each player is asked with their partner's name filled in.
    return { id, kind: q.kind, forMe: phrase(q, ctx.names[o]), forThem: phrase(q, ctx.names[w]) };
  });
  const pairs = open
    ? r.qids.flatMap((_, i) =>
        ([0, 1] as Who[]).map((a) => {
          const j = r.judged?.[idx(a, i)] ?? null;
          return {
            i,
            answerer: a,
            answer: r.moves[a]!.answers[i],
            why: r.moves[a]!.whys[i],
            guess: r.moves[other(a)]!.guesses[i],
            ai: j && j.tier ? { tier: j.tier, note: named(ctx, j.note), sure: j.sure } : null,
            call: r.verdicts[a]?.[i] ?? null,
            final: r.verdicts[a] ? finalTier(r, a, i) : null,
          };
        }),
      )
    : null;
  const s = r.scored;
  return {
    ...base,
    round: {
      id: r.id,
      n: r.n,
      phase,
      questions,
      mine: r.moves[w],
      played: [!!r.moves[0], !!r.moves[1]],
      ruled: [!!r.verdicts[0], !!r.verdicts[1]],
      autoCalls: r.autoCalls ?? [false, false],
      pairs,
      aiResting: resting(r),
      canUseAi: phase === 'rule' && !resting(r) && !!r.judgedAt && Date.now() - r.judgedAt > DUO_WAIT_FOR_CALLS * 1000,
      waitSeconds: DUO_WAIT_FOR_CALLS,
      judgedAt: r.judgedAt ?? null,
      max: DUO_MAX,
      summary: s ? { total: s.total, metres: s.metres, by: s.by, rating: ratingLine(s.total, DUO_MAX), date: r.created } : null,
    },
  };
}

async function read(ctx: Ctx) {
  const [r, h] = await Promise.all([getState<Round>(ctx, V, 'round'), getState<History>(ctx, V, 'history')]);
  return { round: r?.value ?? null, history: h?.value ?? null };
}

async function reply(ctx: Ctx, round: Round | null) {
  if (round) round = await settle(ctx, round);
  const { history } = await read(ctx);
  return json(view(ctx, round, history));
}

function needRound(r: Round | null, id: unknown): Round {
  if (!r || r.id !== id) throw new Fail(409, 'This round has moved on. Refreshing.', { stale: true });
  return r;
}

// ---------- actions ----------

async function stateAction(request: Request, env: any, body: any) {
  const ctx = await loadCouple(env, request, body);
  return reply(ctx, (await read(ctx)).round);
}

async function newAction(request: Request, env: any, body: any) {
  const ctx = await loadCouple(env, request, body);
  const used = (await getState<string[]>(ctx, V, 'used'))?.value ?? [];
  let created: Round | null = null;
  const round = await updateState<Round>(ctx, V, 'round', (cur) => {
    if (cur && phaseOf(cur) !== 'done') return cur; // both phones join the open round
    created = {
      id: crypto.randomUUID(),
      n: (cur?.n ?? 0) + 1,
      created: Date.now(),
      qids: pickQuestions(new Set(used)),
      moves: [null, null],
      judged: null,
      verdicts: [null, null],
    };
    return created;
  });
  if (created) await updateState<string[]>(ctx, V, 'used', (u) => [...(u ?? []), ...round.qids].slice(-USED_KEEP));
  return reply(ctx, round);
}

async function playAction(request: Request, env: any, body: any) {
  const ctx = await loadCouple(env, request, body);
  if (!allow(ctx.visitor, 'duo-play', 30, 60_000)) throw new Fail(429, 'Too many requests. Wait a moment.');
  const list = (x: unknown, max: number) => (Array.isArray(x) && x.length === DUO_Q ? x.map((s) => clip(s, max)) : null);
  const answers = list(body?.answers, LIMITS.answer);
  const guesses = list(body?.guesses, LIMITS.answer);
  const whys = list(body?.whys ?? ['', '', '', '', ''], DUO_WHY_MAX);
  if (!answers || !guesses || !whys) throw new Fail(400, 'Five answers and five guesses, please.');
  if (answers.some((a) => !a)) throw new Fail(400, 'Answer every question about yourself. A guess can stay empty.');
  const round = await updateState<Round>(ctx, V, 'round', (cur) => {
    const r = needRound(cur, body?.round);
    if (r.moves[ctx.who]) throw new Fail(409, 'You already locked these in.', { stale: true });
    const moves: Round['moves'] = [...r.moves];
    moves[ctx.who] = { answers, guesses, whys };
    return { ...r, moves };
  });
  return reply(ctx, round);
}

async function callsAction(request: Request, env: any, body: any) {
  const ctx = await loadCouple(env, request, body);
  const calls = Array.isArray(body?.verdicts) && body.verdicts.length === DUO_Q ? (body.verdicts as unknown[]) : null;
  let round = await updateState<Round>(ctx, V, 'round', (cur) => {
    const r = needRound(cur, body?.round);
    if (phaseOf(r) !== 'rule') throw new Fail(409, 'Not time to make the calls yet.', { stale: true });
    if (r.verdicts[ctx.who]) throw new Fail(409, 'You already made your calls.', { stale: true });
    // Each player rules only on the guesses about their own answers: the move covers those five rows.
    const v: TierKey[] = [];
    for (let i = 0; i < DUO_Q; i++) {
      const guess = r.moves[other(ctx.who)]!.guesses[i];
      if (!guess) v.push('zut');
      else if (calls && typeof calls[i] === 'string' && DUO_RULABLE.includes(calls[i] as string)) v.push(calls[i] as TierKey);
      else throw new Fail(400, 'Make a call on every guess.');
    }
    const verdicts: Round['verdicts'] = [...r.verdicts];
    verdicts[ctx.who] = v;
    const next = { ...r, verdicts };
    if (verdicts[0] && verdicts[1]) next.scored = score(next);
    return next;
  });
  if (round.scored) await finishHistory(ctx, round);
  return reply(ctx, round);
}

/** True when the AI couldn't judge at least one real guess. */
const resting = (r: Round) => !!r.judged && r.judged.some((j, k) => j.tier === null && !!r.moves[other(Math.floor(k / DUO_Q) as Who)]!.guesses[k % DUO_Q]);

/** After the wait, either player may finish the partner's calls with the AI's. */
async function useAiAction(request: Request, env: any, body: any) {
  const ctx = await loadCouple(env, request, body);
  const round = await updateState<Round>(ctx, V, 'round', (cur) => {
    const r = needRound(cur, body?.round);
    if (phaseOf(r) !== 'rule') throw new Fail(409, 'Nothing to fill in.', { stale: true });
    if (!r.judgedAt || Date.now() - r.judgedAt < DUO_WAIT_FOR_CALLS * 1000) throw new Fail(409, 'Give your person a little longer.');
    if (resting(r)) throw new Fail(409, 'The AI couldn’t make every call tonight, so these are yours.');
    const verdicts: Round['verdicts'] = [...r.verdicts];
    const autoCalls: [boolean, boolean] = [...(r.autoCalls ?? [false, false])];
    for (const a of [0, 1] as Who[]) {
      if (verdicts[a]) continue;
      verdicts[a] = r.qids.map((_, i) => (r.moves[other(a)]!.guesses[i] ? (r.judged![idx(a, i)].tier ?? 'far') : 'zut'));
      autoCalls[a] = true;
    }
    const next = { ...r, verdicts, autoCalls };
    next.scored = score(next);
    return next;
  });
  await finishHistory(ctx, round);
  return reply(ctx, round);
}

register(V, { state: stateAction, new: newAction, play: playAction, calls: callsAction, 'use-ai': useAiAction });

