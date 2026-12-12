import type { TierKey } from './shared/game';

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
  final: null | { answers: [string[], string[]]; guesses: [GuessView[], GuessView[]]; scores: [number, number] };
}

export interface CoupleState {
  key: string;
  names: [string, string];
  who: 0 | 1;
  round: RoundView | null;
  history: { n: number; scores: [number, number] }[];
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
  answers: (key: string, who: 0 | 1, round: string, answers: string[]) => post<CoupleState>('/api/answers', { key, who, round, answers }),
  guess: (key: string, who: 0 | 1, round: string, i: number, guess: string, self?: TierKey) =>
    post<{ result: GuessView; state: CoupleState }>('/api/guess', { key, who, round, i, guess, self }),
  forget: (key: string, who: 0 | 1) => post<{ ok: true }>('/api/forget', { key, who }),
};
