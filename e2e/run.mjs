// End-to-end runs of Parisillion with two players, at phone and desktop sizes.
//
//   LUMINAL_MOCK=1 npm run dev            # local server with a stand-in judge
//   node e2e/run.mjs [scenario ...]       # default: every scenario
//
// BASE   where the game runs (default http://127.0.0.1:5173)
// OUT    where screenshots go (default /mnt/project-files/parisillion-overhaul/build/screenshots/<time>)
//
// Each scenario gets two isolated browsers (separate storage, like two phones):
// player A on a phone (390x844) and player B on a desktop (1440x900), and a
// second pass swaps the sizes. Scenarios live in e2e/scenarios/<name>.mjs and
// export `run(t)`, where t gives them the two pages, screenshot() and check().

import { createRequire } from 'node:module';
import { mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
let chromium;
try {
  ({ chromium } = require('playwright'));
} catch {
  ({ chromium } = require('/opt/node22/lib/node_modules/playwright'));
}

const here = dirname(fileURLToPath(import.meta.url));
const BASE = (process.env.BASE || 'http://127.0.0.1:5173').replace(/\/$/, '');
const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
const OUT = process.env.OUT || `/mnt/project-files/parisillion-overhaul/build/screenshots/${stamp}`;
const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
const DESK = { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 };

const wanted = process.argv.slice(2);
const all = readdirSync(join(here, 'scenarios')).filter((f) => f.endsWith('.mjs')).map((f) => f.replace(/\.mjs$/, ''));
const names = wanted.length ? wanted : all;

const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const report = [];
let failed = 0;

for (const name of names) {
  const { run } = await import(join(here, 'scenarios', `${name}.mjs`));
  for (const [label, aSize, bSize] of [
    ['A-phone_B-desktop', PHONE, DESK],
    ['A-desktop_B-phone', DESK, PHONE],
  ]) {
    if (process.env.ONE_PASS && label !== 'A-phone_B-desktop') continue;
    const dir = join(OUT, name, label);
    mkdirSync(dir, { recursive: true });
    const ctxA = await browser.newContext(aSize);
    const ctxB = await browser.newContext(bSize);
    const A = await ctxA.newPage();
    const B = await ctxB.newPage();
    const errors = [];
    for (const [who, p] of [['A', A], ['B', B]]) {
      p.on('pageerror', (e) => errors.push(`${who} pageerror: ${e.message}`));
      p.on('console', (m) => m.type() === 'error' && errors.push(`${who} console: ${m.text()}`));
    }
    let shot = 0;
    const checks = [];
    const t = {
      BASE,
      A,
      B,
      async screenshot(page, what) {
        const file = join(dir, `${String(++shot).padStart(2, '0')}-${what}.png`);
        await page.waitForTimeout(350);
        await page.screenshot({ path: file });
        return file;
      },
      check(ok, what) {
        checks.push({ ok: !!ok, what });
        if (!ok) throw new Error(`check failed: ${what}`);
      },
    };
    const started = Date.now();
    let error = null;
    try {
      await run(t);
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
      await A.screenshot({ path: join(dir, 'zz-failure-A.png') }).catch(() => {});
      await B.screenshot({ path: join(dir, 'zz-failure-B.png') }).catch(() => {});
    }
    const ok = !error && !errors.some((e) => !/favicon|cloudflareinsights/.test(e));
    if (!ok) failed++;
    report.push({ scenario: name, pass: label, ok, seconds: Math.round((Date.now() - started) / 1000), error, pageErrors: errors, checks });
    console.log(`${ok ? 'PASS' : 'FAIL'} ${name} ${label}${error ? ' — ' + error : ''}${errors.length ? `\n  ${errors.join('\n  ')}` : ''}`);
    await ctxA.close();
    await ctxB.close();
  }
}

await browser.close();
mkdirSync(OUT, { recursive: true });
writeFileSync(join(OUT, 'report.json'), JSON.stringify({ base: BASE, at: new Date().toISOString(), report }, null, 2));
console.log(`\n${report.length - failed}/${report.length} passed. Screenshots and report.json in ${OUT}`);
process.exit(failed ? 1 : 0);
