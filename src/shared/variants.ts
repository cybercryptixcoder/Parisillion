// Rules every new variant shares (ideation IDEATION.md §4): tiers, the tower
// climb, the round rating line and the spoiler-free share card.

import { TIERS, type TierKey } from './game';

// Every variant uses the classic game's tiers, so the names and hearts hold.
export { TIERS, type TierKey };

export const TOWER_TOP = 330;

/** Metres climbed for a round: 330 × points ÷ max points. */
export function metresFor(points: number, max: number): number {
  return max > 0 ? Math.round((TOWER_TOP * Math.max(0, Math.min(points, max))) / max) : 0;
}

export function ratingLine(points: number, max: number): string {
  const pct = max > 0 ? (100 * points) / max : 0;
  if (pct >= 90) return 'Une seule âme. One soul, two phones.';
  if (pct >= 70) return 'Très synchro.';
  if (pct >= 50) return 'On the same street.';
  if (pct >= 30) return 'Same city, different arrondissement.';
  return 'Strangers on the Métro. Again?';
}

/** Where a climb ended, as a short sentence: "Past the 2nd floor", "Just short of the summit". */
export function landmarkFor(m: number): string {
  if (m >= 330) return 'Right to the very tip';
  if (m >= 276) return 'Up to the summit';
  if (m >= 250) return 'Just short of the summit';
  if (m >= 116) return 'Past the 2nd floor';
  if (m >= 100) return 'Nearly at the 2nd floor';
  if (m >= 57) return 'Past the 1st floor';
  if (m >= 45) return 'Nearly at the 1st floor';
  return 'Still on the lawn';
}

export function shareCard(variantName: string, date: Date, tiers: TierKey[], metres: number): string {
  const day = date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  return `Parisillion · ${variantName} · ${day}\n${tiers.map((t) => TIERS[t].heart).join('')}\n${metres} m up the tower`;
}

/** The couple's local date in New York, which decides the daily set (YYYY-MM-DD). */
export function nyDate(at = Date.now()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(at);
}

/** A small seeded random number generator (mulberry32) keyed by a string. */
export function seeded(key: string): () => number {
  let h = 1779033703 ^ key.length;
  for (let i = 0; i < key.length; i++) {
    h = Math.imul(h ^ key.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
