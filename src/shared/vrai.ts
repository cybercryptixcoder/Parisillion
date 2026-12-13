// Le Vrai rules shared by the server and the client (IDEATION.md §8).
import type { TierKey } from './game';
import { compareWords, normalise } from './meme';

export const VR_Q = 5;
export const VR_OPTIONS = 4;
export const VR_BLUFF_MAX = 80;

/** True when two options are the same thing (equal, near-equal, or one contains the other). */
export function tooClose(a: string, b: string): boolean {
  const x = normalise(a);
  const y = normalise(b);
  // Answers with no letters or digits (an emoji, "?!") compare as typed, so 🙂 and 😅 are different options.
  if (!x || !y) return !a.trim() || !b.trim() || a.replace(/\s+/g, '') === b.replace(/\s+/g, '');
  if (x === y || x.includes(y) || y.includes(x)) return true;
  return compareWords(a, b) !== 'miss';
}

/** Gives every option the real answer's surface: trimmed, no full stop, the same first-letter case. */
export function styleLike(real: string, s: string): string {
  let t = s.replace(/\s+/g, ' ').trim().replace(/\.+$/, '');
  if (!t) return t;
  const cap = /^\p{Lu}/u.test(real.trim());
  const first = t[0];
  t = (cap ? first.toUpperCase() : first.toLowerCase()) + t.slice(1);
  return t;
}

/**
 * Tier for one guess. `attempts` are the option indices picked, in order. With four
 * options: right first 100, right second 30, else 10. With two options (no AI
 * fakes): right first 100, else 10. An option the answerer said is true too counts as right.
 */
export function vrTier(attempts: number[], real: number, size: number, alsoTrue: number[] = []): TierKey {
  const right = (i: number) => i === real || alsoTrue.includes(i);
  if (attempts.length && right(attempts[0])) return 'same';
  if (size > 2 && attempts.length > 1 && right(attempts[1])) return 'lukewarm';
  return 'far';
}

/** How many picks a guesser gets on a question with this many options. */
export const triesFor = (size: number) => (size > 2 ? 2 : 1);
