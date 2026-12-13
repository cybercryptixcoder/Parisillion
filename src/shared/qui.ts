// Qui de nous? rules shared by the server and the client (IDEATION.md §9).
import type { TierKey } from './variants';

export const QUI_CARDS = 10;
export const QUI_MAX = 1000;
export const QUI_AGREE: TierKey = 'same';
export const QUI_SPLIT: TierKey = 'far';
export type Reaction = 'guilty' | 'lies' | 'fair';
export const REACTIONS: { id: Reaction; label: string }[] = [
  { id: 'guilty', label: 'Guilty 🙋' },
  { id: 'lies', label: 'Lies!' },
  { id: 'fair', label: 'Fair' },
];
export const isReaction = (x: unknown): x is Reaction => x === 'guilty' || x === 'lies' || x === 'fair';
/** Picks are player indexes, so the two phones compare directly. */
export const agrees = (a: 0 | 1, b: 0 | 1) => a === b;
export const quiAsk = (text: string) => `Who’s more likely to ${text}?`;
