// Qui de nous? over the API with two players (IDEATION.md §9). No AI.
//   BASE=http://127.0.0.1:5173 node e2e/api-qui.mjs
const BASE = (process.env.BASE || 'http://127.0.0.1:5173').replace(/\/$/, '');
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
const q = (action, body) => post(`/api/v/qui/${action}`, body);

const { key } = await post('/api/couple', { a: 'Ananya', b: 'Shreyas' });
const A = { key, who: 0 };
const B = { key, who: 1 };
let a = await q('new', A);
let b = await q('new', B);
ok(a.round.id === b.round.id && a.round.cards.length === 10, 'both phones join one round of ten cards');
ok(a.round.daily === true, 'the first round of the day is the daily set');
ok(new Set(a.round.cards.map((c) => c.id)).size === 10, 'ten different prompts');
const round = a.round.id;

let bad = await call('/api/v/qui/picks', { ...A, round, picks: [0, 1, 2] });
ok(bad.status === 400, 'picks must be ten taps of 0 or 1');

// A picks; agree on 7 cards, split on 3. Agree with both index orders.
const pa = [0, 0, 0, 0, 1, 1, 1, 0, 1, 0];
const pb = [0, 0, 0, 0, 1, 1, 1, 1, 0, 1];
a = await q('picks', { ...A, round, picks: pa });
ok(a.round.phase === 'tap' && a.round.theirs === null, 'after one taps, the round still waits');
b = await q('state', B);
ok(b.round.mine === null && b.round.theirs === null && b.round.tapped[0] === true, 'B sees that A tapped, never A’s picks');
ok(!('picks' in b.round.cards[0]), 'cards carry no picks before both tap');
let early = await call('/api/v/qui/react', { ...A, round, i: 0, reaction: 'guilty' });
ok(early.status === 409, 'no reactions before both tap');
b = await q('picks', { ...B, round, picks: pb });
ok(b.round.phase === 'reveal', 'reveal once both tap');
ok(b.round.cards[0].agree && b.round.cards[4].agree && !b.round.cards[7].agree, 'agree on 0/0 and 1/1, split on 0/1');
ok(b.round.summary.total === 730, `7 agree + 3 split = 730 (got ${b.round.summary.total})`);
ok(b.round.summary.metres === Math.round((330 * 730) / 1000), `tower ${b.round.summary.metres} m`);
ok(b.round.summary.likely[0] === 4 && b.round.summary.likely[1] === 3 && b.round.summary.split === 3, 'more likely: Ananya 4, Shreyas 3, split 3');
const again = await q('picks', { ...A, round, picks: pb });
ok(again.round.summary.total === 730, 'a repeat send changes nothing');

let r1 = await call('/api/v/qui/react', { ...B, round, i: 0, reaction: 'lies' });
ok(r1.status === 409, 'only the person picked can react (card 0 picked Ananya)');
a = await q('react', { ...A, round, i: 0, reaction: 'guilty' });
b = await q('state', B);
ok(b.round.cards[0].reactions[0] === 'guilty', 'B sees A’s reaction on the next poll');
a = await q('react', { ...A, round, i: 7, reaction: 'fair' });
b = await q('react', { ...B, round, i: 7, reaction: 'lies' });
ok(b.round.cards[7].reactions.join() === 'fair,lies', 'on a split card both were picked and both can react');
let badr = await call('/api/v/qui/react', { ...A, round, i: 1, reaction: 'lol' });
ok(badr.status === 400, 'unknown reactions are refused');

// Round two: not the daily set, avoids the ten just used.
a = await q('new', A);
ok(a.round.id !== round && a.round.daily === false, 'the second round is a fresh random set');
const first = new Set(b.round.cards.map((c) => c.id));
ok(a.round.cards.every((c) => !first.has(c.id)), 'round two avoids round one’s prompts');
b = await q('state', B);
ok(b.last?.metres === 241 && b.best === 241, 'last and best carry the finished round');

await post('/api/forget', A);
const gone = await call('/api/v/qui/state', A);
ok(gone.status !== 200, 'forget removes the couple and its rounds');

console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
