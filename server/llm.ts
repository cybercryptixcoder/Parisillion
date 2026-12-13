// Shared Luminal client for variants: one JSON-returning call on the game's daily
// spend meter. Follows the Luminal rules the judge uses: always send
// reasoning_effort and max_tokens, JSON mode (json_schema is unsupported), retry
// 429/5xx/socket/empty with backoff, never parse an empty body.
//
// The classic judge (server/judge.ts) stays separate; it belongs to the question
// stream. New variants call askJson() here.

import type { Env } from './env';
import { costMicroUsd, reserve, settle, type Usage } from './limits';

export class CapReached extends Error {
  constructor() {
    super('daily AI budget reached');
  }
}

export interface AskOptions<T> {
  system: string;
  user: string;
  maxTokens: number;
  temperature?: number;
  /** Turns the model's parsed JSON into a value, or null when it's unusable (retried). */
  read: (json: any) => T | null;
  timeoutMs?: number;
}

class Retryable extends Error {}

export async function askJson<T>(env: Env, opts: AskOptions<T>): Promise<{ value: T; usage?: Usage }> {
  if (!env.LUMINAL_API_KEY) throw new Error('LUMINAL_API_KEY is not set');
  const db = env.DB;
  if (db && !(await reserve(db))) throw new CapReached();
  let cost = 0;
  try {
    const out = await call(env, opts);
    cost = costMicroUsd(out.usage);
    return out;
  } finally {
    if (db) await settle(db, cost).catch(() => {});
  }
}

async function call<T>(env: Env, opts: AskOptions<T>): Promise<{ value: T; usage?: Usage }> {
  const base = (env.LUMINAL_BASE_URL || 'https://flash.luminal.cloud/v1').replace(/\/$/, '');
  const body = {
    model: env.LUMINAL_MODEL || 'deepseek-ai/DeepSeek-V4.1-Flash',
    reasoning_effort: 'none',
    max_tokens: opts.maxTokens,
    temperature: opts.temperature ?? 0.3,
    response_format: { type: 'json_object' },
    messages: [
      { role: 'system', content: opts.system },
      { role: 'user', content: opts.user },
    ],
  };
  let last: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt) await new Promise((r) => setTimeout(r, 900 * attempt + Math.random() * 400));
    try {
      const res = await fetch(base + '/chat/completions', {
        method: 'POST',
        headers: { Authorization: `Bearer ${env.LUMINAL_API_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(opts.timeoutMs ?? 20_000),
      });
      const text = await res.text();
      if (res.status === 429 || res.status >= 500) throw new Retryable(`luminal ${res.status}`);
      if (!res.ok) throw new Error(`luminal ${res.status}: ${text.slice(0, 200)}`);
      if (!text.trim()) throw new Retryable('empty body');
      const data = JSON.parse(text);
      const content: string = data?.choices?.[0]?.message?.content ?? '';
      const match = content.match(/\{[\s\S]*\}/);
      if (!match) throw new Retryable('no JSON in reply');
      let parsed: unknown;
      try {
        parsed = JSON.parse(match[0]);
      } catch {
        throw new Retryable('unreadable JSON');
      }
      const value = opts.read(parsed);
      if (value === null) throw new Retryable('unusable reply');
      return { value, usage: data.usage };
    } catch (e) {
      last = e;
      const retry = e instanceof Retryable || (e instanceof Error && (e.name === 'TimeoutError' || e.name === 'TypeError'));
      if (!retry) break;
    }
  }
  throw last instanceof Error ? last : new Error('luminal call failed');
}
