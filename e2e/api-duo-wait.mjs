// Duo: one player is away, and after the real wait (DUO_WAIT_FOR_CALLS) the
// other finishes the round with the AI's calls. Takes a little over 2 minutes.
//   BASE=http://127.0.0.1:5173 node e2e/api-duo-wait.mjs
const BASE = (process.env.BASE || 'http://127.0.0.1:5173').replace(/\/$/, '');
let fails = 0;
const ok = (c, w) => (console.log(`${c ? 'ok  ' : 'FAIL'} ${w}`), c || fails++);
const call = async (path, body) => {
  const res = await fetch(BASE + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  return { status: res.status, data: await res.json().catch(() => null) };
};
const post = async (path, body) => {
  const r = await call(path, body);
  if (r.status !== 200) throw new Error(`${path} ${r.status}: ${JSON.stringify(r.data)}`);
  return r.data;
};
const duo = (a, b) => post(`/api/v/duo/${a}`, b);
const { key } = await post('/api/couple', { a: 'Asha', b: 'Ravi' });
const A = { key, who: 0 };
const B = { key, who: 1 };
let a = await duo('new', A);
const round = a.round.id;
await duo('play', { ...A, round, answers: ['Pad thai', 'My sister', 'The cello', 'Coffee', 'Goa'], guesses: ['dosa', 'mom', 'marathon', '', 'Goa'], whys: ['', '', '', '', ''] });
let b = await duo('play', { ...B, round, answers: ['Masala dosa', 'Mom', 'Run a marathon', 'The news', 'Goa'], guesses: ['noodles', 'sister', 'cello', 'tea', 'goa'], whys: ['', '', '', '', ''] });
for (let k = 0; k < 60 && b.round.phase === 'judging'; k++) await new Promise((r) => setTimeout(r, 1000)), (b = await duo('state', B));
ok(b.round.phase === 'rule' && !b.round.aiResting, 'the real AI judged every guess');
b = await duo('calls', { ...B, round, verdicts: b.round.pairs.filter((p) => p.answerer === 1).map((p) => p.ai?.tier ?? 'zut') });
ok(!b.round.canUseAi && (await call('/api/v/duo/use-ai', { ...B, round })).status === 409, 'B can’t use the AI’s calls before the wait');
const wait = (b.round.waitSeconds ?? 120) + 3;
console.log(`     waiting ${wait} s for Asha, who has gone quiet…`);
await new Promise((r) => setTimeout(r, wait * 1000));
b = await duo('state', B);
ok(b.round.canUseAi, 'after the wait, B is offered the AI’s calls');
b = await duo('use-ai', { ...B, round });
ok(b.round.phase === 'done' && b.round.summary, 'the round finishes with the AI’s calls for Asha’s answers');
const aRows = b.round.pairs.filter((p) => p.answerer === 0);
ok(aRows.every((p) => p.final === (p.guess === '' ? 'zut' : p.ai.tier)), 'Asha’s rows score exactly what the AI called');
console.log(`     total ${b.round.summary.total} → ${b.round.summary.metres} m`);
await post('/api/forget', A);
console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
