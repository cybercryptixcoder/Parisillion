// Stands in for Luminal during local tests (LUMINAL_MOCK=1 npm run dev).
// Answers in the same shape as a real chat completion. The classic judge is
// answered by comparing the two strings; each variant can add its own mock below.

type Msg = { role: string; content: string };

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();

function judge(user: string) {
  const answer = JSON.parse(user.match(/'s answer: (".*")$/m)?.[1] ?? '""');
  const guess = JSON.parse(user.match(/'s guess(?: \([^)]*\))?: (".*")$/m)?.[1] ?? '""');
  const a = norm(answer);
  const g = norm(guess);
  const shared = a.split(' ').filter((w) => w.length > 2 && g.split(' ').includes(w)).length;
  const tier = a === g ? 'same' : shared ? 'close' : g.length > 2 ? 'warm' : 'far';
  return { tier, note: `Mock judge says ${tier}.` };
}

export const variantMocks: ((system: string, user: string) => unknown | undefined)[] = [
  // Fréquence clue check: a clue that talks about a position is refused.
  (system, user) => {
    if (!system.startsWith('You check clues for a party game')) return undefined;
    const clues = [...user.matchAll(/Clue: (".*")$/gm)].map((m) => JSON.parse(m[1]) as string);
    return { results: clues.map((c) => !/\b(almost|pretty|slightly|very|halfway|most of the way|all the way)\b/i.test(c)) };
  },
  // Même Mot rarity: fixed words give each rarity, so the points table can be checked.
  (system, user) => {
    if (!system.startsWith('You rate answers in a word game')) return undefined;
    const ans = (user.match(/Answer: (".*")/)?.[1] ?? '""').toLowerCase();
    if (ans.includes('banana')) return { fits: false, rarity: 'rare' };
    if (ans.includes('bangalore')) return { fits: true, rarity: 'rare' };
    if (ans.includes('lisbon')) return { fits: true, rarity: 'uncommon' };
    return { fits: true, rarity: 'common' };
  },
  // Même Mot same-thing check.
  (system, user) => {
    if (!system.startsWith('Two players each typed an answer')) return undefined;
    const u = user.toLowerCase();
    return { same: u.includes('nyc') && u.includes('new york') };
  },
];

// Le Vrai fake writer: distinct fakes, except "Pad thai" first gets a near-copy
// (to prove the filter and the one refill); "nofakes" answers make the call fail.
const FAKE_POOL = ['Oslo', 'Cairo', 'Lima', 'Quito', 'Hanoi', 'Perth', 'Dakar', 'Riga', 'Accra', 'Porto', 'Tunis', 'Sofia'];
let fakeTurn = 0;
variantMocks.push((system, user) => {
  if (!system.startsWith('You write convincing fake answers')) return undefined;
  if (/nofakes/i.test(user)) return {};
  const answers = [...user.matchAll(/Answer: (".*")$/gm)].map((m) => JSON.parse(m[1]) as string);
  const needs = [...user.matchAll(/Fakes needed: (\d+)/g)].map((m) => Number(m[1]));
  const single = answers.length === 1;
  return {
    fakes: answers.map((a, k) => {
      if (!single && a === 'Pad thai') return ['pad thai', 'Pad Thai noodles', 'Green curry'].slice(0, needs[k]);
      return Array.from({ length: needs[k] }, () => FAKE_POOL[fakeTurn++ % FAKE_POOL.length]);
    }),
  };
});

export function reply(body: { messages: Msg[] }) {
  const system = body.messages.find((m) => m.role === 'system')?.content ?? '';
  const user = body.messages.find((m) => m.role === 'user')?.content ?? '';
  let out: unknown;
  if (system.startsWith('You are the judge in Parisillion') || system.startsWith('You judge Parisillion')) out = /judge-down/.test(user) ? {} : judge(user);
  for (const m of variantMocks) out ??= m(system, user);
  out ??= {};
  return {
    choices: [{ message: { role: 'assistant', content: JSON.stringify(out) } }],
    usage: { prompt_tokens: 200, completion_tokens: 40 },
  };
}
