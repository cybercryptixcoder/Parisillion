// Qui de nous? (IDEATION.md §9): ten "who's more likely to…" cards. Both tap
// the same person to score. No AI.

import { QUI_PROMPTS, type QuiPrompt } from '../../src/shared/content/qui-prompts';
import { agrees, isReaction, QUI_AGREE, QUI_CARDS, QUI_MAX, QUI_SPLIT, type Reaction } from '../../src/shared/qui';
import { metresFor, nyDate, ratingLine, seeded, TIERS } from '../../src/shared/variants';
import { json } from '../env';
import { Fail, getState, loadCouple, other, putState, updateState, type Ctx, type Who } from './kit';
import { register } from './router';

const V = 'qui';
const USED_KEEP = 80;

interface Round {
  id: string;
  n: number;
  created: number;
  daily: boolean;
  prompts: QuiPrompt[];
  picks: [Who[] | null, Who[] | null];
  /** reactions[who][card], only from someone who was picked on that card. */
  reactions: [(Reaction | null)[], (Reaction | null)[]];
  scored?: { total: number; metres: number };
}
interface History {
  rounds: { id: string; n: number; total: number; metres: number; at: number }[];
  daily?: string;
}

function pickPrompts(used: Set<string>, rand: () => number): QuiPrompt[] {
  let pool = QUI_PROMPTS.filter((p) => !used.has(p.id));
  if (pool.length < QUI_CARDS) pool = QUI_PROMPTS.slice();
  const out: QuiPrompt[] = [];
  while (out.length < QUI_CARDS) out.push(pool.splice(Math.floor(rand() * pool.length), 1)[0]);
  return out;
}

const both = (r: Round): r is Round & { picks: [Who[], Who[]] } => !!r.picks[0] && !!r.picks[1];
const total = (r: Round) => (both(r) ? r.picks[0].reduce<number>((s, p, i) => s + TIERS[agrees(p, r.picks[1][i]) ? QUI_AGREE : QUI_SPLIT].points, 0) : 0);

async function read(ctx: Ctx) {
  const [r, h] = await Promise.all([getState<Round>(ctx, V, 'round'), getState<History>(ctx, V, 'history')]);
  return { round: r?.value ?? null, history: h?.value ?? null };
}

async function finishHistory(ctx: Ctx, r: Round) {
  if (!r.scored) return;
  await updateState<History>(ctx, V, 'history', (h) => {
    const rounds = h?.rounds ?? [];
    if (rounds.some((x) => x.id === r.id)) return h!;
    return { ...h, rounds: [...rounds, { id: r.id, n: r.n, total: r.scored!.total, metres: r.scored!.metres, at: Date.now() }].slice(-50) };
  });
}

function view(ctx: Ctx, r: Round | null, history: History | null) {
  const best = Math.max(0, ...(history?.rounds ?? []).map((h) => h.metres));
  const last = history?.rounds.at(-1) ?? null;
  const base = { names: ctx.names, who: ctx.who, best, last: last ? { n: last.n, metres: last.metres } : null };
  if (!r) return { ...base, round: null };
  const w = ctx.who;
  const o = other(w);
  const done = both(r);
  const cards = r.prompts.map((p, i) => {
    if (!done) return { id: p.id, text: p.text };
    const pa = r.picks[0]![i];
    const pb = r.picks[1]![i];
    const agree = agrees(pa, pb);
    return { id: p.id, text: p.text, picks: [pa, pb] as [Who, Who], agree, tier: agree ? QUI_AGREE : QUI_SPLIT, reactions: [r.reactions[0][i], r.reactions[1][i]] };
  });
  let summary = null;
  if (done) {
    const t = total(r);
    const likely: [number, number] = [0, 0];
    let split = 0;
    r.picks[0]!.forEach((p, i) => (agrees(p, r.picks[1]![i]) ? likely[p]++ : split++));
    summary = { total: t, max: QUI_MAX, metres: metresFor(t, QUI_MAX), rating: ratingLine(t, QUI_MAX), likely, split, date: r.created };
  }
  return {
    ...base,
    round: {
      id: r.id,
      n: r.n,
      daily: r.daily,
      phase: done ? 'reveal' : 'tap',
      cards,
      mine: r.picks[w],
      // The partner's picks never leave the server before both have tapped.
      tapped: [!!r.picks[0], !!r.picks[1]],
      theirs: done ? r.picks[o] : null,
      summary,
    },
  };
}

function needRound(r: Round | null, id: unknown): Round {
  if (!r || r.id !== id) throw new Fail(409, 'This round has moved on. Refreshing.', { stale: true });
  return r;
}

async function stateAction(request: Request, env: any, body: any) {
  const ctx = await loadCouple(env, request, body);
  const { round, history } = await read(ctx);
  return json(view(ctx, round, history));
}

async function newAction(request: Request, env: any, body: any) {
  const ctx = await loadCouple(env, request, body);
  const used = (await getState<string[]>(ctx, V, 'used'))?.value ?? [];
  const today = nyDate();
  const before = (await getState<History>(ctx, V, 'history'))?.value ?? null;
  let created = false;
  const round = await updateState<Round>(ctx, V, 'round', (cur) => {
    if (cur && !both(cur)) return cur; // join the open round
    created = true;
    const daily = before?.daily !== today;
    const prompts = daily ? pickPrompts(new Set(), seeded(`qui:${today}`)) : pickPrompts(new Set(used), Math.random);
    return {
      id: crypto.randomUUID(),
      n: (cur?.n ?? 0) + 1,
      created: Date.now(),
      daily,
      prompts,
      picks: [null, null],
      reactions: [Array(QUI_CARDS).fill(null), Array(QUI_CARDS).fill(null)],
    };
  });
  if (created) {
    const ids = round.prompts.map((p) => p.id);
    const cur = await getState<string[]>(ctx, V, 'used');
    await putState(ctx, V, 'used', [...used.filter((id) => !ids.includes(id)), ...ids].slice(-USED_KEEP), cur?.v ?? 0).catch(() => {});
    if (round.daily) await updateState<History>(ctx, V, 'history', (h) => ({ rounds: h?.rounds ?? [], daily: today }));
  }
  return json(view(ctx, round, (await read(ctx)).history));
}

async function picksAction(request: Request, env: any, body: any) {
  const ctx = await loadCouple(env, request, body);
  const picks = body?.picks;
  if (!Array.isArray(picks) || picks.length !== QUI_CARDS || !picks.every((p) => p === 0 || p === 1)) throw new Fail(400, 'Tap a name on every card.');
  needRound((await read(ctx)).round, body?.round);
  const r = await updateState<Round>(ctx, V, 'round', (cur) => {
    const c = needRound(cur, body.round);
    if (c.picks[ctx.who]) return c; // a repeat send changes nothing
    const n: Round = structuredClone(c);
    n.picks[ctx.who] = picks as Who[];
    if (both(n)) {
      const t = total(n);
      n.scored = { total: t, metres: metresFor(t, QUI_MAX) };
    }
    return n;
  });
  if (r.scored) await finishHistory(ctx, r);
  return json(view(ctx, r, (await read(ctx)).history));
}

async function reactAction(request: Request, env: any, body: any) {
  const ctx = await loadCouple(env, request, body);
  const i = body?.i;
  const reaction = body?.reaction === null ? null : body?.reaction;
  if (!Number.isInteger(i) || i < 0 || i >= QUI_CARDS) throw new Fail(400, 'Which card?');
  if (reaction !== null && !isReaction(reaction)) throw new Fail(400, 'Guilty, Lies! or Fair?');
  const r = await updateState<Round>(ctx, V, 'round', (cur) => {
    const c = needRound(cur, body?.round);
    if (!both(c)) throw new Fail(409, 'Reactions open once you’ve both tapped.');
    if (c.picks[0][i] !== ctx.who && c.picks[1][i] !== ctx.who) throw new Fail(409, 'Only the person picked can react to this card.');
    const n: Round = structuredClone(c);
    n.reactions[ctx.who][i] = reaction;
    return n;
  });
  return json(view(ctx, r, (await read(ctx)).history));
}

register(V, { state: stateAction, new: newAction, picks: picksAction, react: reactAction });
