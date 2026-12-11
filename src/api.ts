import type { TierKey } from './shared/game';

export interface JudgeResult {
  tier: TierKey;
  points: number;
  note: string;
  answer: string;
}

export class ApiError extends Error {
  constructor(
    message: string,
    public kind: 'capped' | 'limited' | 'broken' | 'network',
    public answer?: string,
  ) {
    super(message);
  }
}

async function post<T>(path: string, body: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch {
    throw new ApiError('No connection. Check your internet and try again.', 'network');
  }
  let data: any = null;
  try {
    data = await res.json();
  } catch {
    /* handled below */
  }
  if (res.ok && data) return data as T;
  if (data?.error === 'capped') throw new ApiError(data.message, 'capped', data.answer);
  if (res.status === 429) throw new ApiError(data?.error || 'Too many tries at once. Wait a moment.', 'limited');
  if (res.status === 400) throw new ApiError(data?.error || 'Something in that request was off.', 'broken');
  throw new ApiError(data?.error || 'The server didn’t answer. Try again.', 'network');
}

export function sealAnswers(a: string, b: string, q: string[], answers: string[]) {
  return post<{ token: string }>('/api/seal', { a, b, q, answers });
}

export function judge(token: string, i: number, guess: string) {
  return post<JudgeResult>('/api/judge', { token, i, guess });
}
