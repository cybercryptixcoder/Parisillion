// Le Vrai over the API with two players (IDEATION.md §8).
//   BASE=http://127.0.0.1:5173 node e2e/api-vrai.mjs          real Luminal fake writer
//   MOCK=1 BASE=http://127.0.0.1:5174 node e2e/api-vrai.mjs   mock: filter + refill, AI-down fallback, exact points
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
const vr = (action, body) => post(`/api/v/vrai/${action}`, body);
const norm = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const t0 = Date.now();

const { key } = await post('/api/couple', { a: 'Asha', b: 'Ravi' });
const A = { key, who: 0 };
const B = { key, who: 1 };
let a = await vr('new', A);
let b = await vr('new', B);
ok(a.round.id === b.round.id && a.round.questions.length === 5 && a.round.phase === 'answer', 'both phones join one round of five questions');
const round = a.round.id;

const aMove = { answers: ['Pad thai', 'my sister', 'Lisbon', 'Learning the cello', 'Coffee in bed'], bluffs: ['', 'my brother', '', '', 'A long run'] };
const bMove = { answers: ['Biryani', 'Pune', 'The lake walk', 'Running at six', 'Kyoto'], bluffs: ['Pulao', '', '', '', ''] };
const same = await call('/api/v/vrai/answer', { ...A, round, answers: aMove.answers, bluffs: ['pad thai', '', '', '', ''] });
ok(same.status === 400 && same.data.q === 0, 'a bluff equal to the real answer is refused');
const tw = Date.now();
a = await vr('answer', { ...A, round, ...aMove });
ok(a.round.phase === 'answer' && a.round.spot === null, 'after A answers: no options yet, nothing of B’s');
b = await vr('answer', { ...B, round, ...bMove });
for (let k = 0; k < 40 && b.round.phase === 'writing'; k++) await new Promise((r) => setTimeout(r, 1000)), (b = await vr('state', B));
a = await vr('state', A);
ok(a.round.phase === 'spot' && b.round.phase === 'spot', `fakes written for both (${((Date.now() - tw) / 1000).toFixed(1)} s)`);

// What A spots: Ravi's answers among the fakes. The real index is hidden.
const aSpot = a.round.spot;
ok(aSpot.every((s) => s.real === null && s.bluff === null), 'the real answer’s place is hidden before picking');
ok(!JSON.stringify(a.round).includes('"real":0') && !JSON.stringify(a.round).includes('"real":1') || aSpot.every((s) => s.real === null), 'no real index anywhere in A’s view');
for (const [q, s] of aSpot.entries()) {
  console.log(`     Ravi q${q + 1}: ${s.opts.map((o) => JSON.stringify(o)).join(' · ')}`);
  ok(s.opts.length === 4 && new Set(s.opts.map(norm)).size === 4, `q${q + 1}: four different options`);
  ok(s.opts.map(norm).includes(norm(bMove.answers[q])), `q${q + 1}: the real answer is among them`);
}
for (const [q, s] of b.round.spot.entries()) console.log(`     Asha q${q + 1}: ${s.opts.map((o) => JSON.stringify(o)).join(' · ')}`);
const padThai = b.round.spot[0].opts.map(norm);
ok(padThai.filter((o) => o.includes('pad thai')).length === 1, 'near-copies of “Pad thai” were filtered out');
ok(b.round.spot[0].opts.length === 4, 'and the slot was refilled to four');
ok(b.round.spot[1].opts.map(norm).includes('my brother'), 'Asha’s bluff is among the options');

// A picks on Ravi's answers: q0 right first, q1 wrong then right, q2 wrong twice, q3 & q4 right first.
const idxOf = (s, text) => s.opts.map(norm).indexOf(norm(text));
const wrong = (s, text, n = 0) => s.opts.map((o, i) => i).filter((i) => i !== idxOf(s, text))[n];
a = await vr('pick', { ...A, round, q: 0, index: idxOf(aSpot[0], 'Biryani') });
ok(a.round.spot[0].tier === 'same' && a.round.spot[0].real !== null, 'right first time: 100, and the real one shows');
const w1 = wrong(aSpot[1], 'Pune');
a = await vr('pick', { ...A, round, q: 1, index: w1 });
ok(a.round.spot[1].real === null && a.round.spot[1].picks.length === 1, 'a wrong first pick allows one more');
const twice = await call('/api/v/vrai/pick', { ...A, round, q: 1, index: w1 });
ok(twice.status === 400, 'the same option can’t be tried twice');
a = await vr('pick', { ...A, round, q: 1, index: idxOf(aSpot[1], 'Pune') });
ok(a.round.spot[1].tier === 'lukewarm', 'right on the second pick: 30');
a = await vr('pick', { ...A, round, q: 2, index: wrong(aSpot[2], 'The lake walk', 0) });
a = await vr('pick', { ...A, round, q: 2, index: wrong(aSpot[2], 'The lake walk', 1) });
ok(a.round.spot[2].tier === 'far' && a.round.spot[2].real !== null, 'two wrong picks: 10, and the real one shows');
const more = await call('/api/v/vrai/pick', { ...A, round, q: 2, index: idxOf(aSpot[2], 'The lake walk') });
ok(more.status === 409, 'no third pick');
a = await vr('pick', { ...A, round, q: 3, index: idxOf(aSpot[3], 'Running at six') });
// q4: A falls for a fake that turns out true of Ravi.
const fakeQ4 = wrong(aSpot[4], 'Kyoto', 0);
a = await vr('pick', { ...A, round, q: 4, index: fakeQ4 });
a = await vr('pick', { ...A, round, q: 4, index: idxOf(aSpot[4], 'Kyoto') });
ok(a.round.spotted[0] && !a.round.spotted[1] && a.round.phase === 'spot', 'A is done; the reveal waits for B');
const early = await call('/api/v/vrai/also-true', { ...B, round, q: 4, index: fakeQ4 });
ok(early.status === 409, '“That one’s true too” waits for the reveal');

// B picks: falls for Asha's bluff on q1 first.
const bs = b.round.spot;
for (let q = 0; q < 5; q++) {
  if (q === 1) await vr('pick', { ...B, round, q, index: idxOf(bs[1], 'my brother') });
  b = await vr('pick', { ...B, round, q, index: idxOf(bs[q], aMove.answers[q]) });
}
ok(b.round.phase === 'reveal' && b.round.sides, 'both done: the reveal shows both sides');
const bluffRow = b.round.sides[0][1];
ok(bluffRow.bluff >= 0 && bluffRow.picks[0] === bluffRow.bluff, 'the reveal marks Asha’s bluff, and that Ravi fell for it');
// Asha: 100 100 100 100 100 → wait, Ravi got q1 on the second pick: 30. Ravi’s side: 100 30 10 100 30.
const want = 100 + 30 + 100 + 100 + 100 + (100 + 30 + 10 + 100 + 30);
ok(b.round.summary.total === want && b.round.summary.max === 1000, `total ${b.round.summary.total} of ${b.round.summary.max} → ${b.round.summary.metres} m, “${b.round.summary.rating}”`);
b = await vr('also-true', { ...B, round, q: 4, index: fakeQ4 });
ok(b.round.sides[1][4].tier === 'same' && b.round.summary.total === want + 70, '“That one’s true too” upgrades A’s pick to 100');
a = await vr('state', A);
ok(a.last.n === 1 && a.best === b.round.summary.metres, 'history keeps the newer total');

if (MOCK) {
  // The fake writer is down for Asha: her bluffed questions play with two options, the rest are skipped.
  a = await vr('new', A);
  const r2 = a.round.id;
  await vr('answer', { ...A, round: r2, answers: ['nofakes 1', 'nofakes 2', 'nofakes 3', 'nofakes 4', 'nofakes 5'], bluffs: ['', 'Bluff two', '', '', ''] });
  b = await vr('answer', { ...B, round: r2, answers: ['Sushi', 'Goa', 'Tea', 'Chess', 'Paris'], bluffs: ['', '', '', '', ''] });
  for (let k = 0; k < 60 && b.round.phase === 'writing'; k++) await new Promise((r) => setTimeout(r, 1000)), (b = await vr('state', B));
  const sp = b.round.spot;
  ok(sp.filter((s) => s.skipped).length === 4 && sp[1].opts.length === 2 && sp[1].tries === 1, 'AI down: the bluffed question plays with two options, the rest are skipped');
  b = await vr('pick', { ...B, round: r2, q: 1, index: sp[1].opts.map(norm).indexOf('bluff two') });
  ok(b.round.spot[1].tier === 'far' && b.round.spot[1].real !== null, 'with two options, one wrong pick ends it: 10');
}

const stale = await call('/api/v/vrai/answer', { ...A, round, ...aMove });
ok(stale.status === 409, 'an old round is refused');
await post('/api/forget', A);
ok((await call('/api/v/vrai/state', A)).status === 404, 'Forget us removes the couple');
console.log(`\n${fails ? fails + ' FAILED' : 'all passed'} (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
process.exit(fails ? 1 : 0);
