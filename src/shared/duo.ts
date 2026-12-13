// Duo rules shared by the server and the client (IDEATION.md §6).
import type { TierKey } from './game';

export const DUO_Q = 5;
export const DUO_MAX = 1000; // 10 guesses × 100
export const DUO_WHY_MAX = 80;
/** The five calls an answerer can make, best first. Labels speak to the answerer. */
export const DUO_CALLS: { tier: Exclude<TierKey, 'zut'>; label: string }[] = [
  { tier: 'same', label: 'Exactly' },
  { tier: 'close', label: 'So close' },
  { tier: 'warm', label: 'Right idea' },
  { tier: 'lukewarm', label: 'A stretch' },
  { tier: 'far', label: 'Nope' },
];
export const DUO_RULABLE = DUO_CALLS.map((c) => c.tier) as string[];
/** Seconds a player waits for the partner's calls before either may use the AI's. */
export const DUO_WAIT_FOR_CALLS = 120;
