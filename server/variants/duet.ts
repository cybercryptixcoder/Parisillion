// Simultaneous moves for two phones: each player submits a move for a step, and
// neither sees the other's until both are in. Many couple games need exactly
// this (answer then reveal, both pick then compare), so variants build on it.

import { updateState, type Ctx, type Who } from './kit';

export interface DuetStep<M> {
  moves: [M | null, M | null];
  at: [number, number];
}

export interface DuetRound<M, Meta = unknown> {
  id: string;
  n: number;
  meta: Meta;
  steps: DuetStep<M>[];
  created: number;
}

/** The step as one player may see it: the partner's move only once both have moved. */
export function viewStep<M>(step: DuetStep<M> | undefined, who: Who) {
  const mine = step?.moves[who] ?? null;
  const theirsIn = !!step?.moves[who === 0 ? 1 : 0];
  const both = !!mine && theirsIn;
  return { mine, theirsIn, both, theirs: both ? step!.moves[who === 0 ? 1 : 0] : null };
}

/** Records one player's move on a step; a second submit for the same step is ignored. */
export async function submitMove<M, Meta>(
  ctx: Ctx,
  variant: string,
  stateKey: string,
  step: number,
  move: M,
): Promise<DuetRound<M, Meta>> {
  return updateState<DuetRound<M, Meta>>(ctx, variant, stateKey, (cur) => {
    if (!cur) throw new Error('no round');
    const steps = cur.steps.slice();
    while (steps.length <= step) steps.push({ moves: [null, null], at: [0, 0] });
    const s = steps[step];
    if (s.moves[ctx.who]) return cur;
    const moves = s.moves.slice() as [M | null, M | null];
    const at = s.at.slice() as [number, number];
    moves[ctx.who] = move;
    at[ctx.who] = Date.now();
    steps[step] = { moves, at };
    return { ...cur, steps };
  });
}
