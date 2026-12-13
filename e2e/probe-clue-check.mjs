import fs from 'node:fs';
const src = fs.readFileSync(new URL('../', import.meta.url).pathname + 'server/variants/frequence.ts', 'utf8');
const system = src.match(/const CLUE_SYSTEM = `([\s\S]*?)`;/)[1];
const cards = [...fs.readFileSync(new URL('../', import.meta.url).pathname + 'src/shared/content/frequence-cards.ts', 'utf8').matchAll(/left: "(.*?)", right: "(.*?)"/g)].map((m) => [m[1], m[2]]);
const fair = ['The red sofa', 'Bangalore traffic', 'My mum’s rasam', 'Biscuit at the vet', 'Our Lisbon Airbnb', 'Your dad’s breakfast', 'Karaoke night', 'Sunday mornings', 'Cricket in the lane', 'IKEA on a Saturday', 'Your snoring', 'The wedding speech', 'Pineapple pizza', 'Our first flat', 'Taxes', 'Grandma', 'Monday', 'Dogs', 'That one waiter', 'Rain in Paris', 'Your ex', 'Socks with sandals', 'The gym', 'Marriage', 'Weird uncle Raj', 'Cold coffee', 'Normal people', 'A small fire', 'Big hugs', 'Late trains'];
const positional = ['almost all the way over', 'pretty high', 'slightly more than half', 'a bit to the left', 'very much so', 'just past halfway', 'not quite the top', 'kind of low', 'mostly the second one', 'about two thirds'];
const all = [...fair.map((c) => [c, true]), ...positional.map((c) => [c, false])];
let wrong = 0;
for (let i = 0; i < all.length; i += 3) {
  const batch = all.slice(i, i + 3);
  const user = batch.map(([c], k) => { const [l, r] = cards[(i + k * 7) % cards.length]; return `${k + 1}. Scale: ${JSON.stringify(l)} to ${JSON.stringify(r)}. Clue: ${JSON.stringify(c)}`; }).join('\n');
  const res = await fetch(`${process.env.LUMINAL_BASE_URL}/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${process.env.LUMINAL_API_KEY}` }, body: JSON.stringify({ model: process.env.LUMINAL_MODEL, messages: [{ role: 'system', content: system }, { role: 'user', content: user }], max_tokens: 40, temperature: 0, reasoning_effort: 'none', response_format: { type: 'json_object' } }) });
  const j = await res.json();
  const txt = j.choices?.[0]?.message?.content ?? '';
  const out = JSON.parse(txt.slice(txt.indexOf('{'), txt.lastIndexOf('}') + 1)).results;
  batch.forEach(([c, want], k) => { if (out[k] !== want) { wrong++; console.log(`WRONG ${want ? 'refused fair' : 'passed positional'}: "${c}" on`, user.split('\n')[k]); } });
}
console.log(`${all.length - wrong}/${all.length} right`);
