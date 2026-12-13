// Fréquence over the API with two players and the real clue check (IDEATION.md §5).
//   BASE=http://127.0.0.1:5173 node e2e/api-frequence.mjs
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
const fq = (action, body) => post(`/api/v/frequence/${action}`, body);
const ids = (offers) => offers.map((p) => p.map((c) => `${c.id}:${c.left}`).join('|')).join(',');
const TIER = (d) => (d <= 4 ? 'same' : d <= 9 ? 'close' : d <= 15 ? 'warm' : d <= 22 ? 'lukewarm' : d <= 35 ? 'far' : 'zut');
const POINTS = { same: 100, close: 85, warm: 60, lukewarm: 30, far: 10, zut: 0 };
const needle = (t, d) => (t > 50 ? t - d : t + d);

const { key } = await post('/api/couple', { a: 'Asha', b: 'Ravi' });
const A = { key, who: 0 };
const B = { key, who: 1 };

// ---------- round 1: the daily set ----------
let a = await fq('new', A);
let b = await fq('new', B);
ok(a.round.id === b.round.id, 'both phones join the same round');
const round = a.round.id;
ok(a.round.daily === true, 'the first round of the day is the daily set');
ok(a.round.mine.offers.length === 3 && a.round.mine.offers.every((p) => p.length === 2), 'each slot offers two scales to pick from');
ok(a.round.mine.targets.length === 3 && b.round.mine.targets.length === 3, 'each player sees their own three targets');
const leakA = JSON.stringify(a);
ok(a.round.toGuess === null && !leakA.includes(JSON.stringify(b.round.mine.targets)), 'A cannot see B’s cards, clues or targets before clues are in');

// a second couple gets the same daily cards
const other = await post('/api/couple', { a: 'Mei', b: 'Jon' });
const o = await fq('new', { key: other.key, who: 0 });
const o1 = await fq('state', { key: other.key, who: 1 });
ok(ids(o.round.mine.offers) === ids(a.round.mine.offers) && ids(o1.round.mine.offers) === ids(b.round.mine.offers), 'another couple sees the same daily cards');
ok(JSON.stringify(o.round.mine.targets) !== JSON.stringify(a.round.mine.targets), 'targets stay per couple');
await post('/api/forget', { key: other.key, who: 0 });

// local clue check: positions are refused, ordinary clues with a digit or "left" are not
for (const fine of ['My 4 p.m. filter coffee', 'Cups left all over the house']) {
  // the bare number in slot 1 stops the request locally, so nothing is sent; only slot 1 may be named
  const r = await call('/api/v/frequence/clues', { ...A, round, picks: [0, 0, 0], clues: [fine, '73', 'Our Lisbon Airbnb'] });
  ok(r.status === 422 && JSON.stringify(r.data.bad) === '[1]', `clue "${fine}" passes the local check`);
}
for (const bad of ['73', 'far left', 'right in the middle', 'almost all the way over']) {
  const r = await call('/api/v/frequence/clues', { ...A, round, picks: [0, 0, 0], clues: [bad, 'Biscuit at the vet', 'Our Lisbon Airbnb'] });
  ok(r.status === 422 && r.data.bad?.includes(0), `clue "${bad}" rejected locally`);
}
const badPick = await call('/api/v/frequence/clues', { ...A, round, picks: [0, 2, 0], clues: ['Tea', 'Biscuit at the vet', 'Our Lisbon Airbnb'] });
ok(badPick.status === 400, 'a pick other than 0 or 1 is refused');
// AI clue check
const t0 = Date.now();
const ai = await call('/api/v/frequence/clues', { ...A, round, picks: [0, 0, 0], clues: ['most of the way to the top', 'Biscuit at the vet', 'Our Lisbon Airbnb'] });
console.log(`     AI check answered in ${Date.now() - t0} ms: ${ai.status} ${JSON.stringify(ai.data?.bad ?? '')}`);
ok(ai.status === 422 && ai.data.ai === true, 'AI check questions "most of the way to the top"');

a = await fq('clues', { ...A, round, picks: [1, 0, 1], clues: ['Your dad’s breakfast', 'Biscuit at the vet', 'Our Lisbon Airbnb'] });
ok(a.round.phase === 'clues' && a.round.partner.cluesIn === false, 'A waits for B’s clues');
ok(JSON.stringify(a.round.mine.picks) === '[1,0,1]', 'A’s picks are kept');
const q = await call('/api/v/frequence/clues', { ...B, round, picks: [0, 0, 0], clues: ['pretty high', 'My mum’s rasam', 'The red sofa'] });
ok(q.status === 422 && q.data.ai === true && q.data.bad?.[0] === 0, 'AI questions "pretty high" and says it can be sent again');
b = await fq('clues', { ...B, round, picks: [0, 0, 0], clues: ['pretty high', 'My mum’s rasam', 'The red sofa'], insist: [0] });
ok(b.round.mine.clues?.[0] === 'pretty high', 'sending a questioned clue again goes through');
ok(b.round.phase === 'guesses' && b.round.toGuess.clues[0] === 'Your dad’s breakfast', 'B sees A’s clues once both are in');
const aPicked = a.round.mine.offers.map((p, i) => p[[1, 0, 1][i]].id);
ok(JSON.stringify(b.round.toGuess.cards.map((c) => c.id)) === JSON.stringify(aPicked), 'B guesses on the scales A picked');
ok(!JSON.stringify(b.round.toGuess).includes('target') && !JSON.stringify(b).includes(JSON.stringify(a.round.mine.targets)), 'B still cannot see A’s targets');

// needles at known distances: d = 0, 4, 5 on A’s cards and 9, 10, 15 on B’s
async function play(r, A, B, aT, bT, dOnA, dOnB) {
  const gB = aT.map((t, i) => needle(t, dOnA[i])); // B guesses A's cards
  const gA = bT.map((t, i) => needle(t, dOnB[i]));
  let x = await fq('guesses', { ...A, round: r, guesses: gA });
  ok(x.round.phase === 'guesses' && x.round.reveal === null && (await call('/api/v/frequence/state', B)).data.round.reveal === null, 'no reveal and no targets before both needles are in');
  x = await fq('guesses', { ...B, round: r, guesses: gB });
  ok(x.round.phase === 'reveal', 'reveal once both needles are in');
  const got = [0, 1].map((g) => x.round.reveal.items.filter((it) => it.giver === g).map((it) => it.tier));
  const want = [dOnA.map(TIER), dOnB.map(TIER)];
  ok(JSON.stringify(got) === JSON.stringify(want), `tiers match the table for d = ${[...dOnA, ...dOnB].join(', ')}: ${got.flat().join(' ')}`);
  const total = want.flat().reduce((s, t) => s + POINTS[t], 0);
  ok(x.round.reveal.total === total && x.round.reveal.metres === Math.round((330 * total) / 600), `total ${total} → ${x.round.reveal.metres} m, “${x.round.reveal.rating}”`);
  return x;
}
b = await play(round, A, B, a.round.mine.targets, b.round.mine.targets, [0, 4, 5], [9, 10, 15]);
a = await fq('state', A);
ok(a.best === b.round.reveal.metres && a.last?.n === 1 && a.dailyPlayed === true, 'history records the round, and today’s daily is played');

// ---------- round 2: free play ----------
a = await fq('new', A);
ok(a.round.n === 2 && a.round.phase === 'clues' && a.round.daily === false, 'the next round is free play');
const r1 = new Set(b.round.reveal.items.map((it) => it.card.id));
ok(!a.round.mine.offers.flat().some((c) => r1.has(c.id)), 'free play avoids the cards just used');
b = await fq('state', B);
const r2 = a.round.id;
await fq('clues', { ...A, round: r2, picks: [0, 0, 0], clues: ['Tea', 'Paris', 'Grandma'] });
b = await fq('clues', { ...B, round: r2, picks: [1, 1, 1], clues: ['Coffee', 'Rome', 'Grandpa'] });
b = await play(r2, A, B, a.round.mine.targets, b.round.mine.targets, [16, 22, 23], [35, 36, 0]);
const stale = await call('/api/v/frequence/guesses', { ...A, round: round, guesses: [1, 2, 3] });
ok(stale.status === 409 && stale.data.stale, 'a stale round id is refused');

await post('/api/forget', A);
ok((await call('/api/v/frequence/state', A)).status === 404, 'Forget us removes the couple');
console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
