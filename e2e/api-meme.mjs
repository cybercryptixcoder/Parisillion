// Même Mot over the API with two players (IDEATION.md §7).
//   BASE=http://127.0.0.1:5173 node e2e/api-meme.mjs          real Luminal: structure + live rarity
//   MOCK=1 BASE=http://127.0.0.1:5174 node e2e/api-meme.mjs   mock Luminal: the exact points table
const BASE = (process.env.BASE || 'http://127.0.0.1:5173').replace(/\/$/, '');
const MOCK = !!process.env.MOCK;
let fails = 0;
const ok = (cond, what) => {
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${what}`);
  if (!cond) fails++;
};
const call = async (path, body) => {
  const res = await fetch(BASE + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  return { status: res.status, data: await res.json().catch(() => null) };
};
const post = async (path, body) => {
  const r = await call(path, body);
  if (r.status !== 200) throw new Error(`${path} ${r.status}: ${JSON.stringify(r.data)}`);
  return r.data;
};
const mm = (action, body) => post(`/api/v/meme/${action}`, body);
const POINTS = { same: 100, close: 85, warm: 60, lukewarm: 30, far: 10, zut: 0 };

const { key } = await post('/api/couple', { a: 'Asha', b: 'Ravi' });
const A = { key, who: 0 };
const B = { key, who: 1 };
let a = await mm('new', A);
let b = await mm('new', B);
ok(a.round.id === b.round.id && a.round.items.length === 6, 'both phones join one round of six prompts');
const round = a.round.id;
const at = () => a.round.at;
const both = async (wa, wb) => {
  const { p, t } = (await mm('state', A)).round.at;
  a = await mm('word', { ...A, round, p, t, word: wa });
  const live = a.round.items[p].tries[t];
  const hidden = live.theirs === null && !JSON.stringify(a).includes(JSON.stringify(wb));
  b = await mm('word', { ...B, round, p, t, word: wb });
  a = await mm('state', A);
  return { p, t, hidden, tr: a.round.items[p].tries[t], item: a.round.items[p] };
};

// prompt 1: exact match on the first try after normalising
let r = await both('the Bangalore.', 'bangalore');
ok(r.hidden, 'the partner’s word is hidden until both lock in');
ok(r.tr.verdict === 'match' && r.item.result, 'normalised words match (the Bangalore. / bangalore)');
const p1 = r.item.result;
console.log(`     rarity for “${r.item.prompt}” → ${p1.word}: ${p1.rarity}, fits ${p1.fits}, ${p1.tier}`);
if (MOCK) ok(p1.tier === 'same', 'rare first-try match scores 100');

// prompt 2: miss, the two words become the prompt, then a try-2 match
r = await both('Paris', 'Lisbon');
ok(r.tr.verdict === 'miss' && a.round.at.t === 1, 'a miss moves to try 2');
ok(a.round.items[r.p].tries[1].prompt === 'Paris + Lisbon', 'the two words become the next prompt');
r = await both('Europe', 'europe');
ok(r.item.result?.tier === 'warm' && r.item.result.rarity === undefined, 'a try-2 match scores 60 with no rarity call');

// prompt 3: near → both say it counts → match
r = await both('chai', 'masala chai');
ok(r.tr.verdict === 'near' && r.tr.why === 'contains', 'chai / masala chai is near and goes to the couple');
let ra = await mm('rule', { ...A, round, p: r.p, t: r.t, counts: true });
ok(ra.round.items[r.p].tries[r.t].theirRuling === null && !ra.round.items[r.p].result, 'A’s ruling waits for B');
b = await mm('rule', { ...B, round, p: r.p, t: r.t, counts: true });
a = await mm('state', A);
ok(!!a.round.items[r.p].result && a.round.items[r.p].result.word === 'masala chai', 'both say it counts → a match on “masala chai”');

// prompt 4: near → one says no → miss; then two more misses → Pardon 10
r = await both('Barcelona', 'Barcelone');
ok(r.tr.verdict === 'near', 'Barcelona / Barcelone is near (two letters apart)');
await mm('rule', { ...A, round, p: r.p, t: r.t, counts: true });
await mm('rule', { ...B, round, p: r.p, t: r.t, counts: false });
a = await mm('state', A);
ok(a.round.at.p === r.p && a.round.at.t === 1, 'one “Non” makes it a miss and play goes on');
await both('Spain', 'tapas');
r = await both('paella', 'sangria');
ok(r.item.result?.tier === 'far' && a.round.at.p === r.p + 1, 'three misses score 10 and move to the next prompt');

// prompt 5: the AI spots the same thing
r = await both('NYC', 'New York');
console.log(`     NYC / New York → ${r.tr.verdict} (${r.tr.why})`);
ok(r.tr.verdict === 'near' && r.tr.why === 'ai', 'the AI says NYC and New York are the same thing, and the couple rules');
await mm('rule', { ...A, round, p: r.p, t: r.t, counts: true });
await mm('rule', { ...B, round, p: r.p, t: r.t, counts: true });

// prompt 6: an odd word that doesn't fit
r = await both('banana', 'banana');
a = await mm('state', A);
const p6 = a.round.items[r.p].result;
console.log(`     “${a.round.items[r.p].prompt}” → banana: fits ${p6.fits}, ${p6.rarity}, ${p6.tier}`);
if (MOCK) ok(p6.tier === 'lukewarm', 'a match that doesn’t fit the prompt scores 30');

const s = a.round.summary;
const want = a.round.items.reduce((t, it) => t + POINTS[it.result.tier], 0);
ok(!!s && s.total === want && s.metres === Math.round((330 * want) / 600), `summary: ${s?.total} points → ${s?.metres} m, “${s?.rating}”`);
ok(a.last?.n === 1 && a.best === s.metres, 'history keeps the round');
const stale = await call('/api/v/meme/word', { ...A, round, p: 0, t: 0, word: 'late' });
ok(stale.status === 409, 'a word for a finished try is refused');

// spoken mode on one phone: no hand-overs
a = await mm('new', { ...A, spoken: true });
ok(a.round.spoken && a.round.n === 2, 'a spoken round starts on one phone');
const r2 = a.round.id;
const call1 = (body) => mm('call', { ...A, round: r2, ...a.round.at, ...body });
a = await call1({ outcome: 'match', word: 'Lisbon' });
ok(a.round.items[0].result?.word === 'Lisbon', 'spoken match records the word');
if (MOCK) ok(a.round.items[0].result.tier === 'close', 'uncommon word scores 85');
a = await call1({ outcome: 'miss', words: ['rain', 'coffee'] });
ok(a.round.items[1].tries[1].prompt === 'rain + coffee', 'a spoken miss makes the two words the next prompt');
a = await call1({ outcome: 'close', word: 'cafe' });
ok(a.round.items[1].result?.tier === 'lukewarm', 'a close call on try 2 scores one tier below 60');
a = await call1({ outcome: 'miss' });
ok(a.round.items[2].tries[1].prompt === 'your two words', 'skipping the typing keeps going');
for (let i = 0; i < 20 && a.round.at; i++) a = await call1({ outcome: 'miss' });
ok(a.round.summary && a.round.items.every((it) => it.result), 'the spoken round completes with no hand-over');
const wrong = await call('/api/v/meme/word', { ...A, round: r2, p: 0, t: 0, word: 'x' });
ok(wrong.status === 409, 'typed words are refused in a spoken round');

await post('/api/forget', A);
ok((await call('/api/v/meme/state', A)).status === 404, 'Forget us removes the couple');
console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
