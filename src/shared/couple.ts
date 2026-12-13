// The couple map: a few facts each partner writes once, so the judge can tell
// when a guess is meaningful to this couple even if it looks far on paper
// (State College and Bangalore are 13,000 km apart, but one is where he lives
// and the other is home for both of them).
//
// Shared by the page (the form) and the server (storage and the judge).

export type MapWho = 0 | 1 | 'us';

export interface MapField {
  key: string;
  /** Asked as "you": {p} is the partner's name. */
  label: string;
  /** Example answer shown as the placeholder. */
  example: string;
  /** One line on why the game asks, shown under the field. */
  why: string;
}

/** About each partner, written by that partner. Most useful first. */
export const SELF_FIELDS: MapField[] = [
  {
    key: 'grew',
    label: 'Where did you grow up?',
    example: 'Bangalore, then Pune for college',
    why: 'So a guess of your home town counts as close to home.',
  },
  {
    key: 'home',
    label: 'Where do you live now?',
    example: 'State College, Pennsylvania',
    why: 'Same, for where you are today.',
  },
  {
    key: 'people',
    label: 'Who matters most to you, apart from {p}? Pets count.',
    example: 'sister Anu, best friend Rohan, cat Mochi',
    why: 'So “your sister” and “Anu” score the same.',
  },
  {
    key: 'roots',
    label: 'Which languages and food did you grow up with?',
    example: 'Kannada at home, South Indian food',
    why: 'So the judge knows a dosa from a dal.',
  },
  {
    key: 'days',
    label: 'What fills your days?',
    example: 'grad school in computer science, climbing on weekends',
    why: 'Work, study and hobbies give guesses their context.',
  },
];

/** About the two of you, written by either partner. */
export const US_FIELDS: MapField[] = [
  {
    key: 'met',
    label: 'Where and how did you two meet?',
    example: 'a college fest in Bangalore, 2019',
    why: 'For questions about your story.',
  },
  {
    key: 'places',
    label: 'Places that are yours as a couple',
    example: 'Cubbon Park, the Nandi Hills sunrise, Goa in 2023',
    why: 'So “that sunrise trip” can count as Nandi Hills.',
  },
  {
    key: 'setup',
    label: 'How do you live right now?',
    example: 'long-distance, US and India',
    why: 'Together, same city, or apart changes a lot of answers.',
  },
];

export const MAP_FIELD_MAX = 80;

export type MapPart = Record<string, string>;
export interface CoupleMap {
  0: MapPart;
  1: MapPart;
  us: MapPart;
}

export function emptyMap(): CoupleMap {
  return { 0: {}, 1: {}, us: {} };
}

/** Keeps only known keys, trimmed and capped. */
export function cleanPart(input: unknown, fields: MapField[]): MapPart {
  const out: MapPart = {};
  if (!input || typeof input !== 'object') return out;
  for (const f of fields) {
    const v = (input as Record<string, unknown>)[f.key];
    if (typeof v !== 'string') continue;
    const s = v.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, MAP_FIELD_MAX);
    if (s) out[f.key] = s;
  }
  return out;
}

export function filledCount(map: CoupleMap, who: 0 | 1): number {
  return Object.keys(map[who]).length + Object.keys(map.us).length;
}
