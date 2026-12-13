// Fréquence rules shared by the server and the client (IDEATION.md §5).
import type { TierKey } from './game';

export const FQ_CARDS_EACH = 3;
export const FQ_MAX = 600;
export const FQ_CLUE_MAX = 40;
export const FQ_BAND = 4; // the bullseye: within 4 units scores 100

/** Tier for a needle at distance d (0–100 scale) from the target. */
export function fqTier(d: number): TierKey {
  const x = Math.abs(d);
  if (x <= 4) return 'same';
  if (x <= 9) return 'close';
  if (x <= 15) return 'warm';
  if (x <= 22) return 'lukewarm';
  if (x <= 35) return 'far';
  return 'zut';
}

/** Ring half-widths drawn around a target, from the bullseye out (same, close, warm, lukewarm, far). */
export const FQ_RINGS = [4, 9, 15, 22, 35] as const;

// Phrases that only ever describe a spot on the dial. Bare words like "left", "middle",
// "end" and any digit stay allowed ("coffee cups left out", "the middle seat", "my 4 p.m.
// chai", "the 2019 fest"): in the simulated clues (questions/VARIANTS.md) the old word
// list turned away real clues and nothing else. The AI check catches the rest.
const POSITION_PHRASES = [
  /^[\s\d.,%/-]+$/, // a bare number: "73", "80%"
  /\d\s*(%|percent\b|\/\s*10\b|out of\b)/, // "80%", "8/10", "7 out of 10"
  /\b(far|to the|on the|more|bit|slightly|just|very)\s+(left|right)\b/,
  /\b(left|right)[\s-]*(side|end|edge|half|of (the )?(middle|centre|center))\b/,
  /\b(all the way|halfway|midpoint|in between|in the middle|dead (centre|center|middle))\b/,
  /\b(on|of|along) the (scale|dial)\b/,
  /^(the )?(middle|centre|center|edge|end)$/,
];

/** The local clue check: a clue must name a thing, not a position. Null when fine. */
export function fqClueProblem(clue: string): string | null {
  const c = clue.trim();
  if (c.length < 2) return 'A couple of words, please.';
  if (c.length > FQ_CLUE_MAX) return `Keep it under ${FQ_CLUE_MAX} characters.`;
  const lower = c.toLowerCase();
  if (POSITION_PHRASES.some((re) => re.test(lower)))
    return 'Give a thing, not a position. Try a place, a person or a moment.';
  return null;
}
