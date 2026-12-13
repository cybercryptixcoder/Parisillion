// Même Mot rules shared by the server and the client (IDEATION.md §7).
import type { TierKey } from './game';

export const MM_PROMPTS = 6;
export const MM_TRIES = 3;
export const MM_MAX = 600;
export const MM_WORD_MAX = 40;

export type Rarity = 'common' | 'uncommon' | 'rare';

/** Lowercase, no accents or punctuation, no leading article, single spaces. */
export function normalise(word: string): string {
  return word
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim()
    .replace(/^(l|d)['’]\s*/, '')
    .replace(/[’']/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .replace(/^(a|an|the|le|la|les|l)\s+/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** A normalised word and its singular guesses (mangoes → mango, cookies → cookie). */
function forms(n: string): Set<string> {
  const out = new Set([n]);
  const m = n.match(/^(.*?)(\S+)$/);
  if (!m) return out;
  const [, head, last] = m;
  if (last.length >= 4 && last.endsWith('s')) {
    out.add(head + last.slice(0, -1));
    if (last.endsWith('es')) out.add(head + last.slice(0, -2));
  }
  return out;
}

function editDistance(a: string, b: string): number {
  const row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cur = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = cur;
    }
  }
  return row[b.length];
}

const containsWord = (hay: string, needle: string) => ` ${hay} `.includes(` ${needle} `);

/** exact: a match. near: the couple rules on it. miss: try again (unless the AI says same thing). */
export function compareWords(a: string, b: string): 'exact' | 'near' | 'miss' {
  const na = normalise(a);
  const nb = normalise(b);
  if (!na || !nb) return 'miss';
  const fa = forms(na);
  for (const f of forms(nb)) if (fa.has(f)) return 'exact';
  if (containsWord(na, nb) || containsWord(nb, na)) return 'near';
  if (na.length >= 6 && nb.length >= 6 && editDistance(na, nb) <= 2) return 'near';
  return 'miss';
}

/** Points for a match on try t (0-based). Rarity counts on the first try only. */
export function matchTier(t: number, rarity: Rarity, fits: boolean): TierKey {
  if (t === 1) return 'warm';
  if (t >= 2) return 'lukewarm';
  if (!fits) return 'lukewarm';
  return rarity === 'rare' ? 'same' : rarity === 'uncommon' ? 'close' : 'warm';
}

export const NO_MATCH: TierKey = 'far';

/** One tier lower, for a "close" call in spoken mode. */
export function oneLower(t: TierKey): TierKey {
  const order: TierKey[] = ['same', 'close', 'warm', 'lukewarm', 'far'];
  const i = order.indexOf(t);
  return i < 0 ? t : order[Math.min(order.length - 1, i + 1)];
}

export function cleanWord(w: unknown): string | null {
  if (typeof w !== 'string') return null;
  const t = w.replace(/\s+/g, ' ').trim();
  return t && t.length <= MM_WORD_MAX ? t : null;
}
