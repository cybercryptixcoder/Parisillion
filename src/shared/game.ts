// Shared by the page and the Pages Functions.

export type TierKey = 'same' | 'close' | 'warm' | 'lukewarm' | 'far' | 'zut';

export interface Tier {
  key: TierKey;
  name: string;
  points: number;
  heart: string;
  meaning: string;
}

export const TIERS: Record<TierKey, Tier> = {
  same: { key: 'same', name: 'One in a Parisillion', points: 100, heart: '❤️', meaning: 'Same answer' },
  close: { key: 'close', name: 'Ooh là là', points: 85, heart: '🧡', meaning: 'Same idea, one detail off' },
  warm: { key: 'warm', name: 'Très bien', points: 60, heart: '💛', meaning: 'Right neighbourhood' },
  lukewarm: { key: 'lukewarm', name: 'Comme ci, comme ça', points: 30, heart: '🩵', meaning: 'A loose link' },
  far: { key: 'far', name: 'Pardon?', points: 10, heart: '🤍', meaning: 'Not quite' },
  zut: { key: 'zut', name: 'Zut!', points: 0, heart: '🖤', meaning: 'No guess' },
};

export const TIER_ORDER: TierKey[] = ['same', 'close', 'warm', 'lukewarm', 'far', 'zut'];

export const ROUND_SIZE = 7;
export const MAX_POINTS = ROUND_SIZE * 100;
export const TOWER_M = 330;
export const GUESS_SECONDS = 30;

export const LIMITS = { name: 24, question: 160, answer: 80 };

/** Height climbed, in metres, for a points total. */
export function heightFor(points: number): number {
  return Math.round((Math.max(0, Math.min(MAX_POINTS, points)) / MAX_POINTS) * TOWER_M);
}

export const LANDMARKS = [
  { m: 57, label: '1st floor' },
  { m: 116, label: '2nd floor' },
  { m: 276, label: 'Summit' },
];

export function levelFor(m: number): string {
  if (m >= TOWER_M) return 'The very tip of the tower';
  if (m >= 276) return 'Up on the summit';
  if (m >= 116) return 'Past the 2nd floor';
  if (m >= 57) return 'Past the 1st floor';
  if (m > 0) return 'Still climbing the first stairs';
  return 'Still on the ground';
}

/** Loose comparison used to skip the model when the guess is the answer. */
export function normalise(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\b(a|an|the|my|to|of|in|on|go|going)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export interface PublicGame {
  v: 1;
  a: string; // the one who answered
  b: string; // the one who guesses
  q: string[];
}

const te = new TextEncoder();
const td = new TextDecoder();

export function b64uEncode(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function b64uDecode(s: string): Uint8Array {
  const pad = s.length % 4 ? '='.repeat(4 - (s.length % 4)) : '';
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/') + pad);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function encodePublic(g: PublicGame): string {
  return b64uEncode(te.encode(JSON.stringify(g)));
}

/** Reads the names and questions from a token without the server. Answers stay sealed. */
export function readPublic(token: string): PublicGame | null {
  try {
    const [pub, sealed] = token.split('.');
    if (!pub || !sealed) return null;
    const g = JSON.parse(td.decode(b64uDecode(pub))) as PublicGame;
    if (g.v !== 1 || typeof g.a !== 'string' || typeof g.b !== 'string') return null;
    if (!Array.isArray(g.q) || g.q.length !== ROUND_SIZE || g.q.some((x) => typeof x !== 'string')) return null;
    return g;
  } catch {
    return null;
  }
}
