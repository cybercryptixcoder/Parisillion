// What this device remembers: the couples it has joined, and who it plays as.
// Browser storage can be unavailable (private modes, some embeds); the game then
// keeps everything in memory and the couple key is how you get back in.

export interface Linked {
  key: string;
  who: 0 | 1;
  names: [string, string];
  /** Both partners play on this one device, passing it back and forth. */
  shared: boolean;
}

const STORE = 'parisillion:couples';
let memory: Linked[] = [];

function read(): Linked[] {
  try {
    const v = JSON.parse(localStorage.getItem(STORE) || '[]');
    return Array.isArray(v) ? v.filter((x) => typeof x?.key === 'string' && (x.who === 0 || x.who === 1)) : memory;
  } catch {
    return memory;
  }
}

function write(list: Linked[]) {
  memory = list;
  try {
    localStorage.setItem(STORE, JSON.stringify(list));
  } catch {
    /* memory only */
  }
}

export const device = {
  /** Most recently used first. */
  all: read,
  current(): Linked | null {
    return read()[0] ?? null;
  },
  remember(l: Linked) {
    write([l, ...read().filter((x) => x.key !== l.key)].slice(0, 6));
  },
  update(key: string, patch: Partial<Linked>) {
    const list = read();
    const i = list.findIndex((x) => x.key === key);
    if (i < 0) return;
    list[i] = { ...list[i], ...patch };
    write(list);
  },
  forget(key: string) {
    write(read().filter((x) => x.key !== key));
  },
};

/** Drafts of unsent answers, so a reload doesn't lose them. */
export const drafts = {
  get(round: string, who: number): string[] {
    try {
      const v = JSON.parse(sessionStorage.getItem(`parisillion:draft:${round}:${who}`) || '[]');
      return Array.isArray(v) ? v.map(String) : [];
    } catch {
      return [];
    }
  },
  set(round: string, who: number, answers: string[]) {
    try {
      sessionStorage.setItem(`parisillion:draft:${round}:${who}`, JSON.stringify(answers));
    } catch {
      /* fine */
    }
  },
  clear(round: string, who: number) {
    try {
      sessionStorage.removeItem(`parisillion:draft:${round}:${who}`);
    } catch {
      /* fine */
    }
  },
};

export function formatKey(key: string): string {
  return key.slice(0, 4) + '-' + key.slice(4);
}
