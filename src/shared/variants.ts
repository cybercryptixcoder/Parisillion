// Rules every new variant shares (ideation IDEATION.md §4): tiers, the tower
// climb, the round rating line and the spoiler-free share card.

export type VTier = 'one' | 'ooh' | 'bien' | 'comme' | 'pardon';

export const VTIERS: Record<VTier, { points: number; name: string; emoji: string }> = {
  one: { points: 100, name: 'One in a Parisillion', emoji: '🎯' },
  ooh: { points: 85, name: 'Ooh là là', emoji: '💛' },
  bien: { points: 60, name: 'Très bien', emoji: '🟨' },
  comme: { points: 30, name: 'Comme ci, comme ça', emoji: '🟧' },
  pardon: { points: 0, name: 'Pardon?', emoji: '⬜' },
};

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

export function landmarkFor(m: number): string {
  if (m >= 330) return 'the very tip';
  if (m >= 276) return 'the summit';
  if (m >= 116) return 'the 2nd floor';
  if (m >= 57) return 'the 1st floor';
  return 'the lawn';
}

export function shareCard(variantName: string, date: Date, tiers: VTier[], metres: number): string {
  const day = date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  return `Parisillion · ${variantName} · ${day}\n${tiers.map((t) => VTIERS[t].emoji).join('')}\n${metres} m up the tower`;
}
