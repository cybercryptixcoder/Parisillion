// Every way to play Parisillion, and which one this visit uses.
//
// Each variant is its own module, loaded only when picked, so the classic game's
// bundle stays the same size. A variant owns the whole page: it renders into
// document.body and may use the shared scene, API client and device storage.
// The couple key is shared, so a linked couple can switch variants freely.

export interface VariantInfo {
  id: string;
  name: string;
  /** One line for the switcher: what you do in this variant. */
  blurb: string;
  /** Short label shown beside the name, like "New". Optional. */
  tag?: string;
  load: () => Promise<unknown>;
}

export const VARIANTS: VariantInfo[] = [
  {
    id: 'classic',
    name: 'Classic',
    blurb: 'Answer seven questions about yourselves, then guess each other’s answers.',
    load: () => import('../main'),
  },
  {
    id: 'frequence',
    name: 'Fréquence',
    blurb: 'Give a clue from your life together. Your person sets the dial.',
    tag: 'New',
    load: () => import('./frequence'),
  },
  {
    id: 'meme',
    name: 'Même Mot',
    blurb: 'Say the same word at the same time. Rare matches score more.',
    tag: 'New',
    load: () => import('./meme'),
  },
  {
    id: 'duo',
    name: 'Duo',
    blurb: 'The classic game, faster: answer and guess at the same time, then reveal together. You decide what counts as close.',
    tag: 'New',
    load: () => import('./duo'),
  },
  {
    id: 'vrai',
    name: 'Le Vrai',
    blurb: 'The AI writes fakes of your answers. Can your person spot the real one?',
    tag: 'New',
    load: () => import('./vrai'),
  },
  {
    id: 'qui',
    name: 'Qui de nous?',
    blurb: 'Who’s more likely to…? Both tap at once. Agree to score.',
    tag: 'New',
    load: () => import('./qui'),
  },
];

const STORE = 'parisillion:variant';

function stored(): string | null {
  try {
    return localStorage.getItem(STORE);
  } catch {
    return null;
  }
}

/** The variant for this visit: ?v= in the address wins, then the last one picked. */
export function activeVariant(): VariantInfo {
  const fromUrl = new URLSearchParams(location.search).get('v');
  const id = fromUrl || stored() || 'classic';
  const v = VARIANTS.find((x) => x.id === id) ?? VARIANTS[0];
  if (fromUrl && v.id === fromUrl) remember(v.id);
  return v;
}

export function remember(id: string) {
  try {
    localStorage.setItem(STORE, id);
  } catch {
    /* the address still carries it */
  }
}

/** Reloads into another variant, keeping the couple link in the hash. */
export function switchTo(id: string) {
  remember(id);
  const url = new URL(location.href);
  if (id === 'classic') url.searchParams.delete('v');
  else url.searchParams.set('v', id);
  location.assign(url.toString());
}
