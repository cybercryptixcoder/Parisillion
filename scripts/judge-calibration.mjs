// Runs the real server judge against scripts/judge-cases.json with live Luminal calls.
// Usage: LUMINAL_API_KEY=... node scripts/judge-calibration.mjs [--runs 3] [--no-context] [--no-why] [--only id,id] [--out file.json]
// Keys come from the environment only. Nothing is written except --out.
import { createServer } from 'vite';
import { readFileSync, writeFileSync } from 'node:fs';

const args = process.argv.slice(2);
const opt = (name, dflt) => { const i = args.indexOf(name); return i < 0 ? dflt : args[i + 1]; };
const flag = (name) => args.includes(name);
const runs = Number(opt('--runs', '1'));
const only = opt('--only', '') ? opt('--only', '').split(',') : null;
const out = opt('--out', '');

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
const judge = await vite.ssrLoadModule('/server/judge.ts');
const { cases, couple } = JSON.parse(readFileSync(opt('--cases', '') || new URL('./judge-cases.json', import.meta.url), 'utf8'));
const env = { LUMINAL_API_KEY: process.env.LUMINAL_API_KEY, LUMINAL_BASE_URL: process.env.LUMINAL_BASE_URL, LUMINAL_MODEL: process.env.LUMINAL_MODEL };
if (!env.LUMINAL_API_KEY) throw new Error('LUMINAL_API_KEY missing');

const todo = [];
for (const c of cases) if (!only || only.includes(c.id)) for (let r = 0; r < runs; r++) todo.push({ c, r });

const results = [];
let usage = { prompt: 0, completion: 0 };
async function one({ c, r }) {
  const answerer = couple.names[c.who];
  const guesser = couple.names[1 - c.who];
  const context = !flag('--no-context') && judge.formatContext ? judge.formatContext(couple.map, couple.names) : undefined;
  const input = { question: c.q, kind: c.kind, answer: c.a, why: flag('--no-why') ? '' : c.why, guess: c.g, answerer, guesser, context };
  const t0 = Date.now();
  try {
    const v = await judge.judgeGuess(env, input);
    usage.prompt += v.usage?.prompt_tokens ?? 0; usage.completion += v.usage?.completion_tokens ?? 0;
    results.push({ id: c.id, run: r, expect: c.expect, tier: v.tier, pass: c.expect.includes(v.tier), sure: v.sure, link: v.link, note: v.note, ms: Date.now() - t0 });
  } catch (e) {
    results.push({ id: c.id, run: r, expect: c.expect, tier: 'ERROR', pass: false, note: String(e.message || e), ms: Date.now() - t0 });
  }
}
const pool = Number(opt('--pool', '3'));
let next = 0;
await Promise.all(Array.from({ length: pool }, async () => { while (next < todo.length) await one(todo[next++]); }));
await vite.close();

results.sort((a, b) => cases.findIndex((c) => c.id === a.id) - cases.findIndex((c) => c.id === b.id) || a.run - b.run);
for (const r of results) console.log(`${r.pass ? 'PASS' : 'FAIL'}  ${r.id.padEnd(12)} ${r.tier.padEnd(9)} want ${r.expect.join('/').padEnd(22)} ${r.sure === false ? '(unsure) ' : ''}${r.link ? '[' + r.link + '] ' : ''}${r.note}`);
const pass = results.filter((r) => r.pass).length;
const byCase = {};
for (const r of results) (byCase[r.id] ??= new Set()).add(r.tier);
const unstable = Object.entries(byCase).filter(([, s]) => s.size > 1).map(([k, s]) => `${k}:${[...s].join('/')}`);
const ms = results.map((r) => r.ms).sort((a, b) => a - b);
const named = results.filter((r) => r.note && new RegExp(`\\b${couple.names[1 - (cases.find((c) => c.id === r.id)?.who ?? 0)]}\\b`).test(r.note));
console.log(`\nNotes that name the guesser (they should say "you"): ${named.length}/${results.length}${named.length ? ' ' + named.map((r) => r.id).join(', ') : ''}.`);
console.log(`${pass}/${results.length} within expected tiers. Unstable across runs: ${unstable.length ? unstable.join(', ') : 'none'}.`);
console.log(`Latency median ${ms[Math.floor(ms.length / 2)]} ms, p90 ${ms[Math.floor(ms.length * 0.9)]} ms. Tokens in ${usage.prompt}, out ${usage.completion}.`);
if (out) writeFileSync(out, JSON.stringify({ at: new Date().toISOString(), args, pass, total: results.length, unstable, usage, results }, null, 1));
