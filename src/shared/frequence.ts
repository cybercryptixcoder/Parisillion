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
  if (x <= 10) return 'close';
  if (x <= 17) return 'warm';
  if (x <= 25) return 'lukewarm';
  if (x <= 40) return 'far';
  return 'zut';
}

/** Ring half-widths drawn around a target, from the bullseye out (same, close, warm, lukewarm, far). */
export const FQ_RINGS = [4, 10, 17, 25, 40] as const;

const POSITION_WORDS = ['left', 'right', 'middle', 'centre', 'center', 'halfway', 'edge', 'end', 'scale', 'dial', 'needle', 'number'];

/** The local clue check: a clue must name a thing, not a position. Null when fine. */
export function fqClueProblem(clue: string): string | null {
  const c = clue.trim();
  if (c.length < 2) return 'A couple of words, please.';
  if (c.length > FQ_CLUE_MAX) return `Keep it under ${FQ_CLUE_MAX} characters.`;
  const lower = c.toLowerCase();
  if (/[0-9%]/.test(c) || POSITION_WORDS.some((w) => new RegExp(`\\b${w}\\b`).test(lower)))
    return 'Give a thing, not a position. Try a place, a person or a moment.';
  return null;
}
