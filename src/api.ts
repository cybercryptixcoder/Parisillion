import type { TierKey } from './shared/game';
import type { CoupleMap, MapPart } from './shared/couple';

export interface QuestionView {
  id: string;
  slot: string;
  kind: string;
  ask: string; // as put to me
  theirs: string; // as put to my partner
}

export interface GuessView {
  i: number;
  guess: string;
  tier: TierKey;
  points: number;
  note: string;
  answer: string;
  /** The answerer's "because", '' when none. */
  why: string;
  /** False when the judge says the call rests on what the answer means to them. */
  sure: boolean;
  /** The judge's own tier, when the answerer raised it. */
  judged?: TierKey;
}

export type Phase = 'answer' | 'waitAnswers' | 'guess' | 'waitGuesses' | 'done';

export interface RoundView {
  id: string;
  n: number;
  questions: QuestionView[];
  answered: [boolean, boolean];
  guessed: [number, number];
  phase: Phase;
  mine: GuessView[];
  final: null | { answers: [string[], string[]]; whys?: [string[], string[]]; guesses: [GuessView[], GuessView[]]; scores: [number, number] };
}

export interface CoupleState {
  key: string;
  names: [string, string];
  who: 0 | 1;
  round: RoundView | null;
  history: { n: number; scores: [number, number] }[];
  /** Both partners' facts and the shared ones; both can read all of it. */
  map?: CoupleMap;
}

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public extra: Record<string, any> = {},
  ) {
    super(message);
  }
}

async function post<T>(path: string, body: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  } catch {
    throw new ApiError('No connection. Check your internet and try again.', 0);
  }
  let data: any = null;
  try {
    data = await res.json();
  } catch {
    /* handled below */
  }
  if (res.ok && data) return data as T;
  throw new ApiError(data?.error || 'The server didn’t answer. Try again.', res.status, data ?? {});
}

export const api = {
  create: (a: string, b: string) => post<CoupleState>('/api/couple', { a, b }),
  state: (key: string, who: 0 | 1) => post<CoupleState>('/api/state', { key, who }),
  round: (key: string, who: 0 | 1, fresh = false) => post<CoupleState>('/api/round', { key, who, fresh }),
  answers: (key: string, who: 0 | 1, round: string, answers: string[], whys: string[] = []) =>
    post<CoupleState>('/api/answers', { key, who, round, answers, whys }),
  guess: (key: string, who: 0 | 1, round: string, i: number, guess: string, self?: TierKey) =>
    post<{ result: GuessView; state: CoupleState }>('/api/guess', { key, who, round, i, guess, self }),
  map: (key: string, who: 0 | 1, part: { self?: MapPart; us?: MapPart }) => post<CoupleState>('/api/map', { key, who, ...part }),
  bump: (key: string, who: 0 | 1, round: string, i: number, tier: TierKey) => post<CoupleState>('/api/bump', { key, who, round, i, tier }),
  forget: (key: string, who: 0 | 1) => post<{ ok: true }>('/api/forget', { key, who }),
};
