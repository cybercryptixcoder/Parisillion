// Duo over the API with two players (IDEATION.md §6).
//   BASE=http://127.0.0.1:5173 node e2e/api-duo.mjs          real Luminal judge
//   MOCK=1 BASE=http://127.0.0.1:5174 node e2e/api-duo.mjs   mock judge, plus the AI-down path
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
const duo = (action, body) => post(`/api/v/duo/${action}`, body);
const POINTS = { same: 100, close: 85, warm: 60, lukewarm: 30, far: 10, zut: 0 };
const t0 = Date.now();

const { key } = await post('/api/couple', { a: 'Asha', b: 'Ravi' });
const A = { key, who: 0 };
const B = { key, who: 1 };
// What a friend would know: Asha grew up in Bangalore, they met at Penn State.
await post('/api/map', { ...A, self: { grew: 'Bangalore', home: 'Pittsburgh' } });
await post('/api/map', { ...B, self: { grew: 'Pune' }, us: { met: 'At Penn State, in State College' } });

let a = await duo('new', A);
let b = await duo('new', B);
ok(a.round.id === b.round.id && a.round.questions.length === 5 && a.round.phase === 'play', 'both phones join one round of five questions');
const round = a.round.id;
ok(a.round.questions.every((q, i) => q.forMe === b.round.questions[i].forThem), 'each player sees the partner’s wording under the guess');
const ids = a.round.questions.map((q) => q.id);
ok(new Set(ids).size === 5, 'five different questions');

const aMove = {
  answers: ['Bangalore', 'Pad thai', 'Coffee first thing', 'My sister', 'Our first trip to Goa'],
  guesses: ['Pune', 'Biryani', '', 'Learn the cello', 'The lake walk'],
  whys: ['home', '', '', '', ''],
};
const bMove = {
  answers: ['Pune', 'Biryani', 'Running at six', 'Learn the cello', 'The lake walk'],
  guesses: ['State College', 'Pad thai', 'Coffee first', 'Her sister', 'Goa'],
  whys: ['', '', '', '', ''],
};
a = await duo('play', { ...A, round, ...aMove });
ok(a.round.phase === 'play' && a.round.pairs === null && !JSON.stringify(a).includes('Running at six'), 'before both play, A sees nothing of B’s');
b = await call('/api/v/duo/state', B);
ok(!JSON.stringify(b.data).includes('Pad thai') && !JSON.stringify(b.data).includes('Pune"') === true, 'and B sees nothing of A’s');
const again = await call('/api/v/duo/play', { ...A, round, ...aMove });
ok(again.status === 409, 'A can’t lock in twice');
const empty = await call('/api/v/duo/play', { ...B, round, ...bMove, answers: ['', 'x', 'x', 'x', 'x'] });
ok(empty.status === 400, 'every own answer is needed');

const tj = Date.now();
b = await duo('play', { ...B, round, ...bMove });
for (let k = 0; k < 40 && b.round.phase === 'judging'; k++) await new Promise((r) => setTimeout(r, 1000)), (b = await duo('state', B));
ok(b.round.phase === 'rule', `the AI judges all ten guesses (${((Date.now() - tj) / 1000).toFixed(1)} s)`);
a = await duo('state', A);
const pairs = a.round.pairs;
ok(pairs.length === 10 && pairs[0].i === 0 && pairs[0].answerer === 0 && pairs[1].answerer === 1, 'reveal goes question by question, A’s answer then B’s');
for (const p of pairs) console.log(`     q${p.i + 1} ${p.answerer ? 'Ravi' : 'Asha'} said ${JSON.stringify(p.answer)}, guess ${JSON.stringify(p.guess)} → ${p.ai?.tier ?? '(none)'}  ${p.ai?.note ?? ''}`);
const skipped = pairs.find((p) => p.answerer === 1 && p.i === 2);
ok(skipped.guess === '' && skipped.ai === null, 'a skipped guess gets no AI call');
ok(!JSON.stringify(a).match(/Avery|Rowan/), 'notes come back with the couple’s names, not the stand-ins');
const home = pairs.find((p) => p.answerer === 0 && p.i === 0);
ok(['close', 'warm', 'lukewarm'].includes(home.ai?.tier) || MOCK, `State College for Bangalore, with the couple map: ${home.ai?.tier}`);

// B may not rule on A's rows: the move only ever covers B's own answers.
const bad = await call('/api/v/duo/calls', { ...B, round, verdicts: ['nonsense', 'same', 'same', 'same', 'same'] });
ok(bad.status === 400, 'a call that isn’t one of the five chips is refused');
const aCalls = pairs.filter((p) => p.answerer === 0).map((p) => p.ai?.tier ?? 'far');
aCalls[0] = 'same'; // Asha: "State College is home too"
a = await duo('calls', { ...A, round, verdicts: aCalls });
ok(a.round.phase === 'rule' && a.round.ruled[0] && !a.round.ruled[1], 'A’s calls wait for B');
const early = await call('/api/v/duo/use-ai', { ...A, round });
ok(early.status === 409, 'the AI’s calls can’t be used before the wait');
const bCalls = pairs.filter((p) => p.answerer === 1).map((p) => p.ai?.tier ?? 'far');
b = await duo('calls', { ...B, round, verdicts: bCalls });
ok(b.round.phase === 'done' && b.round.summary, 'both calls in: the round is done');
const finals = b.round.pairs.map((p) => p.final);
const want = b.round.pairs.map((p) => (p.guess === '' ? 'zut' : p.answerer === 0 ? aCalls[p.i] : bCalls[p.i]));
ok(JSON.stringify(finals) === JSON.stringify(want), 'each guess scores the answerer’s call; a skipped guess is zut');
const total = want.reduce((s, t) => s + POINTS[t], 0);
ok(b.round.summary.total === total && b.round.summary.metres === Math.round((330 * total) / 1000), `total ${total} of 1000 → ${b.round.summary.metres} m, “${b.round.summary.rating}”`);
ok(b.round.summary.by[0] + b.round.summary.by[1] === total, `points by guesser: Asha ${b.round.summary.by[0]}, Ravi ${b.round.summary.by[1]}`);
a = await duo('state', A);
ok(a.best === b.round.summary.metres && a.last.n === 1, 'history keeps the round');

// Round 2: fresh questions; the AI-down path where the mock can be told to fail.
a = await duo('new', A);
ok(a.round.n === 2 && !a.round.questions.some((q) => ids.includes(q.id)), 'the next round asks new questions');
if (MOCK) {
  // The judge is down for this round: no presets, every row needs a tap; the wait unlocks "use the AI's calls".
  const r2 = a.round.id;
  await duo('play', { ...A, round: r2, answers: ['a1', 'a2', 'a3', 'a4', 'a5'], guesses: ['judge-down', 'judge-down', '', 'judge-down', 'judge-down'], whys: ['', '', '', '', ''] });
  b = await duo('play', { ...B, round: r2, answers: ['b1', 'b2', 'b3', 'b4', 'b5'], guesses: ['judge-down', 'judge-down', 'judge-down', 'judge-down', 'judge-down'], whys: ['', '', '', '', ''] });
  for (let k = 0; k < 60 && b.round.phase === 'judging'; k++) await new Promise((r) => setTimeout(r, 1000)), (b = await duo('state', B));
  ok(b.round.aiResting && b.round.pairs.every((p) => p.ai === null), 'judge down: no AI calls, and the reveal says the AI is resting');
  const missing = await call('/api/v/duo/calls', { ...B, round: r2, verdicts: [null, null, null, null, null] });
  ok(missing.status === 400, 'with no presets, every guess needs a tap');
  b = await duo('calls', { ...B, round: r2, verdicts: ['same', 'close', 'warm', 'lukewarm', 'far'] });
  ok(b.round.ruled[1] && !b.round.ruled[0], 'B’s own taps are taken');
}
const stale = await call('/api/v/duo/play', { ...A, round, ...aMove });
ok(stale.status === 409 && stale.data.stale, 'an old round id is refused');

await post('/api/forget', A);
ok((await call('/api/v/duo/state', A)).status === 404, 'Forget us removes the couple');
console.log(`\n${fails ? fails + ' FAILED' : 'all passed'} (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
process.exit(fails ? 1 : 0);
