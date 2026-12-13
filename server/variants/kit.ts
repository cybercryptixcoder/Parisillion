// What every variant's server side shares: finding the couple from its key, and a
// small sealed key-value store per couple and variant, with a version number so two
// phones writing at once can't silently overwrite each other.

import { allow } from '../limits';
import { getCouple, normaliseKey, open, seal, touch, type Couple } from '../store';
import { json, visitorOf, type Env } from '../env';

export type Who = 0 | 1;
export const other = (w: Who): Who => (w === 0 ? 1 : 0);

export class Fail extends Error {
  constructor(public status: number, message: string, public extra: Record<string, unknown> = {}) {
    super(message);
  }
}

export function failResponse(e: unknown): Response {
  if (e instanceof Fail) return json({ error: e.message, ...e.extra }, e.status);
  console.error('variant error', e);
  return json({ error: 'Something went wrong on our side. Try again.' }, 500);
}

export interface Ctx {
  env: Env;
  db: D1Database;
  couple: Couple;
  who: Who;
  names: [string, string];
  visitor: string;
}

export async function loadCouple(env: Env, request: Request, body: any): Promise<Ctx> {
  if (!env.DB || !env.SEAL_KEY) throw new Fail(503, 'The game’s storage isn’t set up on this server.');
  const db = env.DB;
  const visitor = visitorOf(request);
  if (!allow(visitor, 'lookup', 90, 60_000)) throw new Fail(429, 'Too many requests. Wait a moment.');
  const key = normaliseKey(body?.key);
  const who = body?.who === 1 ? 1 : body?.who === 0 ? 0 : null;
  if (!key || who === null) throw new Fail(400, 'That couple key doesn’t look right. It has eight letters and numbers.');
  const couple = await getCouple(db, key);
  if (!couple) {
    if (!allow(visitor, 'miss', 12, 600_000)) throw new Fail(429, 'Too many wrong keys. Try again in a few minutes.');
    throw new Fail(404, 'No couple has that key. Check it with your person.');
  }
  await touch(db, key);
  return { env, db, couple, who, names: [couple.name0, couple.name1], visitor };
}

// ---------- sealed variant state ----------

let ready: Promise<unknown> | null = null;
function ensure(db: D1Database) {
  ready ??= db
    .prepare(
      `CREATE TABLE IF NOT EXISTS vstate (couple TEXT NOT NULL, variant TEXT NOT NULL, k TEXT NOT NULL, data TEXT NOT NULL, v INTEGER NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (couple, variant, k))`,
    )
    .run()
    .catch((e) => {
      ready = null;
      throw e;
    });
  return ready;
}

const aad = (couple: string, variant: string, k: string) => `vstate:${couple}:${variant}:${k}`;

export interface Stored<T> {
  value: T;
  v: number;
}

export async function getState<T>(ctx: Ctx, variant: string, k: string): Promise<Stored<T> | null> {
  await ensure(ctx.db);
  const row = (await ctx.db
    .prepare('SELECT data, v FROM vstate WHERE couple = ?1 AND variant = ?2 AND k = ?3')
    .bind(ctx.couple.key, variant, k)
    .first()) as { data: string; v: number } | null;
  if (!row) return null;
  return { value: await open<T>(ctx.env.SEAL_KEY, row.data, aad(ctx.couple.key, variant, k)), v: row.v };
}

/**
 * Writes a value only if the stored version is still `expected` (0 = must not exist).
 * Returns the new version, or null when someone else wrote first.
 */
export async function putState<T>(ctx: Ctx, variant: string, k: string, value: T, expected: number): Promise<number | null> {
  await ensure(ctx.db);
  const data = await seal(ctx.env.SEAL_KEY, value, aad(ctx.couple.key, variant, k));
  const now = Date.now();
  const row =
    expected === 0
      ? await ctx.db
          .prepare('INSERT INTO vstate (couple, variant, k, data, v, at) VALUES (?1, ?2, ?3, ?4, 1, ?5) ON CONFLICT DO NOTHING RETURNING v')
          .bind(ctx.couple.key, variant, k, data, now)
          .first()
      : await ctx.db
          .prepare('UPDATE vstate SET data = ?4, v = v + 1, at = ?5 WHERE couple = ?1 AND variant = ?2 AND k = ?3 AND v = ?6 RETURNING v')
          .bind(ctx.couple.key, variant, k, data, now, expected)
          .first();
  return row ? (row as { v: number }).v : null;
}

/**
 * Read-modify-write with retries: `change` gets the current value (or null) and
 * returns the next one. Use it for every two-player update.
 */
export async function updateState<T>(ctx: Ctx, variant: string, k: string, change: (cur: T | null) => T): Promise<T> {
  for (let attempt = 0; attempt < 6; attempt++) {
    const cur = await getState<T>(ctx, variant, k);
    const next = change(cur?.value ?? null);
    if ((await putState(ctx, variant, k, next, cur?.v ?? 0)) !== null) return next;
    await new Promise((r) => setTimeout(r, 40 + Math.random() * 80));
  }
  throw new Fail(409, 'Your person changed this at the same moment. Try again.');
}

/** Removes every variant's state for a couple ("Forget us"). */
export async function forgetVariants(db: D1Database, couple: string) {
  await ensure(db);
  await db.prepare('DELETE FROM vstate WHERE couple = ?1').bind(couple).run();
}
