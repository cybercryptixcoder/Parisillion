// Couples, rounds, answers and guesses in D1.
//
// A couple is reached by its key alone, like a cubelet scramble key: eight characters
// from an alphabet with no 0/o or 1/l/i to misread. Either partner can open the couple
// on any device with it. Answers, guesses and the judge's notes are stored encrypted
// (AES-GCM with SEAL_KEY), bound to their round and player, so the database never
// holds them in clear. Couples untouched for 180 days are deleted.

import { b64uDecode, b64uEncode, ROUND_SIZE } from '../src/shared/game';
import { emptyMap, type CoupleMap, type MapPart } from '../src/shared/couple';

export const KEY_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';
export const KEY_LENGTH = 8;
export const RETENTION_DAYS = 180;

export function newKey(): string {
  const a = new Uint32Array(KEY_LENGTH);
  crypto.getRandomValues(a);
  let k = '';
  for (const n of a) k += KEY_ALPHABET[n % KEY_ALPHABET.length];
  return k;
}

export function normaliseKey(text: unknown): string | null {
  const k = String(text ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
  if (k.length !== KEY_LENGTH) return null;
  for (const c of k) if (!KEY_ALPHABET.includes(c)) return null;
  return k;
}

// ---------- encryption ----------

const te = new TextEncoder();
const td = new TextDecoder();
const keyCache = new Map<string, Promise<CryptoKey>>();

function aesKey(secret: string): Promise<CryptoKey> {
  let k = keyCache.get(secret);
  if (!k) {
    k = crypto.subtle
      .digest('SHA-256', te.encode('parisillion/store/v1:' + secret))
      .then((raw) => crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']));
    keyCache.set(secret, k);
  }
  return k;
}

export async function seal(secret: string, value: unknown, aad: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(
    await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: te.encode(aad) }, await aesKey(secret), te.encode(JSON.stringify(value))),
  );
  const out = new Uint8Array(12 + ct.length);
  out.set(iv);
  out.set(ct, 12);
  return b64uEncode(out);
}

export async function open<T>(secret: string, blob: string, aad: string): Promise<T> {
  const bytes = b64uDecode(blob);
  const plain = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: bytes.slice(0, 12), additionalData: te.encode(aad) },
    await aesKey(secret),
    bytes.slice(12),
  );
  return JSON.parse(td.decode(plain)) as T;
}

// ---------- schema ----------

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS couples (key TEXT PRIMARY KEY, name0 TEXT NOT NULL, name1 TEXT NOT NULL, created INTEGER NOT NULL, active INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS rounds (id TEXT PRIMARY KEY, couple TEXT NOT NULL, n INTEGER NOT NULL, qids TEXT NOT NULL, created INTEGER NOT NULL, UNIQUE (couple, n))`,
  `CREATE TABLE IF NOT EXISTS answers (round TEXT NOT NULL, who INTEGER NOT NULL, data TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (round, who))`,
  `CREATE TABLE IF NOT EXISTS guesses (round TEXT NOT NULL, who INTEGER NOT NULL, i INTEGER NOT NULL, data TEXT NOT NULL, tier TEXT NOT NULL, points INTEGER NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (round, who, i))`,
  `CREATE INDEX IF NOT EXISTS rounds_by_couple ON rounds (couple, n)`,
  // The couple map: one sealed row per part ('0', '1', 'us'). See src/shared/couple.ts.
  `CREATE TABLE IF NOT EXISTS maps (couple TEXT NOT NULL, part TEXT NOT NULL, data TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (couple, part))`,
];

let ready: Promise<unknown> | null = null;
export function ensureSchema(db: D1Database) {
  ready ??= (async () => {
    for (const sql of SCHEMA) await db.prepare(sql).run();
  })().catch((e) => {
    ready = null;
    throw e;
  });
  return ready;
}

// ---------- couples ----------

export interface Couple {
  key: string;
  name0: string;
  name1: string;
  created: number;
  active: number;
}

export async function createCouple(db: D1Database, name0: string, name1: string): Promise<Couple> {
  await ensureSchema(db);
  await cleanup(db);
  const now = Date.now();
  for (let attempt = 0; attempt < 5; attempt++) {
    const key = newKey();
    const row = await db
      .prepare('INSERT INTO couples (key, name0, name1, created, active) VALUES (?1, ?2, ?3, ?4, ?4) ON CONFLICT(key) DO NOTHING RETURNING key')
      .bind(key, name0, name1, now)
      .first();
    if (row) return { key, name0, name1, created: now, active: now };
  }
  throw new Error('could not allocate a key');
}

export async function getCouple(db: D1Database, key: string): Promise<Couple | null> {
  await ensureSchema(db);
  return (await db.prepare('SELECT key, name0, name1, created, active FROM couples WHERE key = ?1').bind(key).first()) as Couple | null;
}

export async function touch(db: D1Database, key: string) {
  await db.prepare('UPDATE couples SET active = ?2 WHERE key = ?1').bind(key, Date.now()).run();
}

export async function forget(db: D1Database, key: string) {
  const rounds = `SELECT id FROM rounds WHERE couple = ?1`;
  await db.prepare(`DELETE FROM guesses WHERE round IN (${rounds})`).bind(key).run();
  await db.prepare(`DELETE FROM answers WHERE round IN (${rounds})`).bind(key).run();
  await db.prepare('DELETE FROM rounds WHERE couple = ?1').bind(key).run();
  await db.prepare('DELETE FROM maps WHERE couple = ?1').bind(key).run();
  await db.prepare('DELETE FROM couples WHERE key = ?1').bind(key).run();
  // Variants keep their own sealed state (server/variants/kit.ts); the table may not exist yet.
  await db.prepare('DELETE FROM vstate WHERE couple = ?1').bind(key).run().catch(() => {});
}

async function cleanup(db: D1Database) {
  const cutoff = Date.now() - RETENTION_DAYS * 86_400_000;
  const stale = await db.prepare('SELECT key FROM couples WHERE active < ?1 LIMIT 20').bind(cutoff).all();
  for (const r of (stale.results ?? []) as { key: string }[]) await forget(db, r.key);
}

// ---------- rounds ----------

export interface Round {
  id: string;
  couple: string;
  n: number;
  qids: string[];
  created: number;
}

export async function rounds(db: D1Database, key: string): Promise<Round[]> {
  const res = await db.prepare('SELECT id, couple, n, qids, created FROM rounds WHERE couple = ?1 ORDER BY n').bind(key).all();
  return ((res.results ?? []) as any[]).map((r) => ({ ...r, qids: JSON.parse(r.qids) }));
}

export async function createRound(db: D1Database, key: string, n: number, qids: string[]): Promise<Round | null> {
  const id = `${key}-${n}`;
  const now = Date.now();
  const row = await db
    .prepare('INSERT INTO rounds (id, couple, n, qids, created) VALUES (?1, ?2, ?3, ?4, ?5) ON CONFLICT DO NOTHING RETURNING id')
    .bind(id, key, n, JSON.stringify(qids), now)
    .first();
  return row ? { id, couple: key, n, qids, created: now } : null;
}

// ---------- answers and guesses ----------

export interface GuessRow {
  who: number;
  i: number;
  data: string;
  tier: string;
  points: number;
}

export async function answeredBy(db: D1Database, roundId: string): Promise<{ who: number; data: string }[]> {
  const res = await db.prepare('SELECT who, data FROM answers WHERE round = ?1').bind(roundId).all();
  return (res.results ?? []) as unknown as { who: number; data: string }[];
}

export async function saveAnswers(db: D1Database, roundId: string, who: number, data: string): Promise<boolean> {
  const row = await db
    .prepare('INSERT INTO answers (round, who, data, at) VALUES (?1, ?2, ?3, ?4) ON CONFLICT DO NOTHING RETURNING who')
    .bind(roundId, who, data, Date.now())
    .first();
  return row !== null;
}

export async function guessesFor(db: D1Database, roundId: string): Promise<GuessRow[]> {
  const res = await db.prepare('SELECT who, i, data, tier, points FROM guesses WHERE round = ?1 ORDER BY who, i').bind(roundId).all();
  return (res.results ?? []) as unknown as GuessRow[];
}

export async function saveGuess(db: D1Database, roundId: string, who: number, i: number, data: string, tier: string, points: number): Promise<boolean> {
  const row = await db
    .prepare('INSERT INTO guesses (round, who, i, data, tier, points, at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7) ON CONFLICT DO NOTHING RETURNING i')
    .bind(roundId, who, i, data, tier, points, Date.now())
    .first();
  return row !== null;
}

export const aadAnswers = (roundId: string, who: number) => `answers:${roundId}:${who}`;
export const aadGuess = (roundId: string, who: number, i: number) => `guess:${roundId}:${who}:${i}`;

export function isComplete(answered: number, guesses: GuessRow[]): boolean {
  return answered === 2 && guesses.length === ROUND_SIZE * 2;
}

/** Older rounds stored a plain array of answers; newer ones add the answerer's "because"s. */
export interface Answers {
  a: string[];
  w: string[];
}
export function readAnswers(v: unknown): Answers {
  if (Array.isArray(v)) return { a: v.map(String), w: v.map(() => '') };
  const o = (v ?? {}) as Partial<Answers>;
  const a = Array.isArray(o.a) ? o.a.map(String) : [];
  const w = Array.isArray(o.w) ? o.w.map((x) => String(x ?? '')) : [];
  return { a, w: a.map((_, i) => w[i] ?? '') };
}

export async function updateGuess(db: D1Database, roundId: string, who: number, i: number, data: string, tier: string, points: number) {
  await db.prepare('UPDATE guesses SET data = ?4, tier = ?5, points = ?6 WHERE round = ?1 AND who = ?2 AND i = ?3').bind(roundId, who, i, data, tier, points).run();
}

// ---------- the couple map ----------

export type MapKey = '0' | '1' | 'us';
export const aadMap = (key: string, part: MapKey) => `map:${key}:${part}`;

export async function getMap(db: D1Database, secret: string, key: string): Promise<CoupleMap> {
  await ensureSchema(db);
  const res = await db.prepare('SELECT part, data FROM maps WHERE couple = ?1').bind(key).all();
  const map = emptyMap();
  for (const r of (res.results ?? []) as { part: MapKey; data: string }[]) {
    try {
      const part = await open<MapPart>(secret, r.data, aadMap(key, r.part));
      if (r.part === 'us') map.us = part;
      else map[r.part === '1' ? 1 : 0] = part;
    } catch {
      /* unreadable after a key change: treat as empty */
    }
  }
  return map;
}

export async function saveMapPart(db: D1Database, secret: string, key: string, part: MapKey, value: MapPart) {
  await ensureSchema(db);
  if (!Object.keys(value).length) {
    await db.prepare('DELETE FROM maps WHERE couple = ?1 AND part = ?2').bind(key, part).run();
    return;
  }
  const data = await seal(secret, value, aadMap(key, part));
  await db
    .prepare('INSERT INTO maps (couple, part, data, at) VALUES (?1, ?2, ?3, ?4) ON CONFLICT(couple, part) DO UPDATE SET data = ?3, at = ?4')
    .bind(key, part, data, Date.now())
    .run();
}
