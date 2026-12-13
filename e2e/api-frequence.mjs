// Fréquence over the API with two players and the real clue check.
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

const { key } = await post('/api/couple', { a: 'Asha', b: 'Ravi' });
const A = { key, who: 0 };
const B = { key, who: 1 };
let a = await fq('new', A);
let b = await fq('new', B);
ok(a.round.id === b.round.id, 'both phones join the same round');
const round = a.round.id;
ok(a.round.mine.targets.length === 3 && b.round.mine.targets.length === 3, 'each player sees their own three targets');
const leak = (v, partnerTargets) => JSON.stringify(v).includes('"targets"') && JSON.stringify(v.round.toGuess ?? {}).includes('target');
ok(!leak(a) && a.round.toGuess === null, 'A cannot see B’s cards, clues or targets before clues are in');

// swap once, then refused
const before = a.round.mine.cards[1].id;
a = await fq('swap', { ...A, round, i: 1 });
ok(a.round.mine.cards[1].id !== before && a.round.mine.swapsLeft === 0, 'swap gives a fresh card once');
ok((await call('/api/v/frequence/swap', { ...A, round, i: 0 })).status === 409, 'second swap refused');

// local clue check
for (const bad of ['73', 'far left', 'right in the middle']) {
  const r = await call('/api/v/frequence/clues', { ...A, round, clues: [bad, 'Biscuit at the vet', 'Our Lisbon Airbnb'] });
  ok(r.status === 422 && r.data.bad?.includes(0), `clue "${bad}" rejected locally (${r.data?.error})`);
}
// AI clue check: a position phrased without the banned words
const t0 = Date.now();
const ai = await call('/api/v/frequence/clues', { ...A, round, clues: ['almost all the way over', 'Biscuit at the vet', 'Our Lisbon Airbnb'] });
console.log(`     AI check answered in ${Date.now() - t0} ms: ${ai.status} ${JSON.stringify(ai.data?.bad ?? '')}`);
ok(ai.status === 422, 'AI check rejects "almost all the way over"');

a = await fq('clues', { ...A, round, clues: ['Your dad’s breakfast', 'Biscuit at the vet', 'Our Lisbon Airbnb'] });
ok(a.round.phase === 'clues' && a.round.partner.cluesIn === false, 'A waits for B’s clues');
const q = await call('/api/v/frequence/clues', { ...B, round, clues: ['pretty high', 'My mum’s rasam', 'The red sofa'] });
ok(q.status === 422 && q.data.ai === true && q.data.bad?.[0] === 0, 'AI questions "pretty high" and says it can be sent again');
b = await fq('clues', { ...B, round, clues: ['pretty high', 'My mum’s rasam', 'The red sofa'], insist: [0] });
ok(b.round.mine.clues?.[0] === 'pretty high', 'sending a questioned clue again goes through');
ok(b.round.phase === 'guesses' && b.round.toGuess.clues[0] === 'Your dad’s breakfast', 'B sees A’s clues once both are in');
ok(!JSON.stringify(b.round.toGuess).includes('target'), 'B still cannot see A’s targets');
ok((await call('/api/v/frequence/state', B)).data.round.reveal === null, 'no reveal before guesses');

// guesses chosen to land at known distances from the partner's targets
const aT = a.round.mine.targets; // A's targets, guessed by B
const bT = b.round.mine.targets; // B's targets, guessed by A
const clamp = (x) => Math.max(0, Math.min(100, x));
const offs = [0, 9, 30];
const gB = aT.map((t, i) => clamp(t + (t > 50 ? -offs[i] : offs[i])));
const gA = bT.map((t, i) => clamp(t + (t > 50 ? -[4, 17, 26][i] : [4, 17, 26][i])));
a = await fq('guesses', { ...A, round, guesses: gA });
ok(a.round.phase === 'guesses' && a.round.reveal === null, 'A waits for B’s needles');
b = await fq('guesses', { ...B, round, guesses: gB });
ok(b.round.phase === 'reveal', 'reveal once both needles are in');
const tiers = b.round.reveal.items.map((x) => `${x.giver}:${x.tier}`).join(' ');
console.log('     tiers', tiers, 'total', b.round.reveal.total, 'metres', b.round.reveal.metres, '|', b.round.reveal.rating);
const want = { '0': ['one', 'ooh', 'pardon'], '1': ['one', 'bien', 'pardon'] };
const got = { 0: b.round.reveal.items.filter((x) => x.giver === 0).map((x) => x.tier), 1: b.round.reveal.items.filter((x) => x.giver === 1).map((x) => x.tier) };
ok(JSON.stringify(got[0]) === JSON.stringify(want[0]) && JSON.stringify(got[1]) === JSON.stringify(want[1]), 'tiers match the distance table (d=0,9,30 and 4,17,26)');
ok(b.round.reveal.total === 100 + 85 + 0 + 100 + 60 + 0 && b.round.reveal.metres === Math.round((330 * 345) / 600), 'total 345 → 190 m');
a = await fq('state', A);
ok(a.best === b.round.reveal.metres && a.last?.n === 1, 'history records the round as best');
const c = await fq('new', A);
ok(c.round.n === 2 && c.round.phase === 'clues', 'a new round starts after the reveal');
await post('/api/forget', A);
ok((await call('/api/v/frequence/state', A)).status === 404, 'Forget us removes the couple');
console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
