// Two guards on AI spend (contract D12).
//
// 1. A per-visitor rate limit, kept in memory per isolate. It holds no storage and
//    no personal data; it only slows one visitor hammering the same location.
// 2. A hard daily spending cap, counted in D1. The table holds one row per UTC day
//    with a call count and estimated spend in micro-dollars. Nothing else.

const windows = new Map<string, number[]>();

export function allow(visitor: string, bucket: string, limit: number, windowMs: number): boolean {
  const now = Date.now();
  const key = bucket + ':' + visitor;
  const hits = (windows.get(key) ?? []).filter((t) => now - t < windowMs);
  if (hits.length >= limit) {
    windows.set(key, hits);
    return false;
  }
  hits.push(now);
  windows.set(key, hits);
  if (windows.size > 5000) {
    for (const [k, v] of windows) if (!v.length || now - v[v.length - 1] > windowMs) windows.delete(k);
  }
  return true;
}

export const DAILY_CAP_MICRO_USD = 3_000_000; // $3.00 a day, approved by the owner 2026-12-11
const RESERVE = 1_500; // reserved before each call, settled to the real cost after

// DeepSeek list price for V4.1 Flash, used as the estimate (Luminal publishes none).
const PRICE = { input: 0.3, cached: 0.006, output: 1.2 }; // dollars per million tokens = micro-dollars per token

export interface Usage {
  prompt_tokens?: number;
  completion_tokens?: number;
  prompt_tokens_details?: { cached_tokens?: number };
}

export function costMicroUsd(u: Usage | undefined): number {
  if (!u) return RESERVE;
  const cached = u.prompt_tokens_details?.cached_tokens ?? 0;
  const fresh = Math.max(0, (u.prompt_tokens ?? 0) - cached);
  return Math.ceil(fresh * PRICE.input + cached * PRICE.cached + (u.completion_tokens ?? 0) * PRICE.output);
}

let schemaReady: Promise<unknown> | null = null;

function ensureSchema(db: D1Database) {
  schemaReady ??= db
    .prepare(
      'CREATE TABLE IF NOT EXISTS spend (day TEXT PRIMARY KEY, calls INTEGER NOT NULL DEFAULT 0, micro_usd INTEGER NOT NULL DEFAULT 0)',
    )
    .run()
    .catch((e) => {
      schemaReady = null;
      throw e;
    });
  return schemaReady;
}

export function today(): string {
  return new Date().toISOString().slice(0, 10);
}

/** True when today's spend can't fit another call; scoring falls back to the players. */
export async function meterFull(db: D1Database, day = today()): Promise<boolean> {
  await ensureSchema(db);
  const row = (await db.prepare('SELECT micro_usd FROM spend WHERE day = ?1').bind(day).first()) as { micro_usd: number } | null;
  return !!row && row.micro_usd + RESERVE > DAILY_CAP_MICRO_USD;
}

/** Reserves room for one call. False when today's cap is reached. */
export async function reserve(db: D1Database, day = today()): Promise<boolean> {
  await ensureSchema(db);
  const row = await db
    .prepare(
      `INSERT INTO spend (day, calls, micro_usd) VALUES (?1, 1, ?2)
       ON CONFLICT(day) DO UPDATE SET calls = calls + 1, micro_usd = micro_usd + ?2
       WHERE spend.micro_usd + ?2 <= ?3
       RETURNING micro_usd`,
    )
    .bind(day, RESERVE, DAILY_CAP_MICRO_USD)
    .first();
  return row !== null;
}

/** Replaces the reservation with the real cost (0 when the call never ran). */
export async function settle(db: D1Database, actual: number, day = today()): Promise<void> {
  await db
    .prepare('UPDATE spend SET micro_usd = MAX(0, micro_usd + ?2) WHERE day = ?1')
    .bind(day, actual - RESERVE)
    .run();
}
