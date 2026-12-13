// Two players through a full classic round over the API alone, with whatever
// judge the server has (real Luminal when LUMINAL_API_KEY is set). Prints every
// verdict so the scoring can be read. Works against the dev server or any deploy:
//   BASE=http://127.0.0.1:5173 node e2e/api-classic.mjs
const BASE = (process.env.BASE || 'http://127.0.0.1:5173').replace(/\/$/, '');
const post = async (path, body) => {
  const res = await fetch(BASE + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(`${path} ${res.status}: ${JSON.stringify(data)}`);
  return data;
};
const A_ANS = ['Pad thai', 'Grandma’s kitchen', 'State College', 'Coffee first', 'My sister', 'Learn the cello', 'Our first trip'];
const B_ANS = ['Masala dosa', 'Cricket in the lane', 'Bangalore', 'Read the news', 'Mom', 'Run a marathon', 'Goa'];
const guessesOf = (ans) => ans.map((a, i) => (i % 3 === 0 ? a.toLowerCase() : i % 3 === 1 ? a.split(' ')[0] : 'no idea really'));

const t0 = Date.now();
const created = await post('/api/couple', { a: 'Asha', b: 'Ravi' });
const key = created.key;
let s = await post('/api/round', { key, who: 0 });
const round = s.round.id;
await post('/api/answers', { key, who: 0, round, answers: A_ANS });
s = await post('/api/answers', { key, who: 1, round, answers: B_ANS });
console.log('phase after answers:', s.round.phase);
for (const [who, theirs] of [[0, B_ANS], [1, A_ANS]]) {
  const gs = guessesOf(theirs);
  for (let i = 0; i < 7; i++) {
    const r = await post('/api/guess', { key, who, round, i, guess: gs[i] });
    console.log(`${who ? 'Ravi' : 'Asha'} q${i + 1}: "${gs[i]}" vs "${theirs[i]}" -> ${r.result.tier} (+${r.result.points}) ${r.result.note ?? ''}`);
  }
}
s = await post('/api/state', { key, who: 0 });
console.log('final phase:', s.round.phase, 'scores:', JSON.stringify(s.round.final?.scores));
await post('/api/forget', { key, who: 0 });
console.log(`forgot couple; ${Math.round((Date.now() - t0) / 1000)} s total`);
