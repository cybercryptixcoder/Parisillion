// Même Mot on the client (IDEATION.md §7). Two phones type at once and flip
// together; one phone plays it out loud and the holder calls the result.

import { MM_WORD_MAX } from '../../shared/meme';
import { landmarkFor, shareCard, TIERS, type TierKey } from '../../shared/variants';
import { ApiError, device, ensureCouple, esc, frame, poll, scene, vpost, type Frame, type Linked } from '../kit';
import './meme.css';

type Who = 0 | 1;
interface TryView {
  prompt: string;
  mine: string | null;
  theirs: string | null;
  theirsIn: boolean;
  verdict: null | 'match' | 'near' | 'miss';
  why: null | 'contains' | 'ai';
  myRuling: boolean | null;
  theirRuling: boolean | null;
  theirRulingIn: boolean;
}
interface Result {
  tier: TierKey;
  word: string | null;
  rarity?: 'common' | 'uncommon' | 'rare';
  fits?: boolean;
}
interface ItemView {
  prompt: string;
  result: Result | null;
  tries: TryView[];
}
interface RoundView {
  id: string;
  n: number;
  daily: boolean;
  spoken: boolean;
  at: { p: number; t: number } | null;
  items: ItemView[];
  total: number;
  max: number;
  summary: null | { total: number; metres: number; rating: string; date: number };
}
interface View {
  names: [string, string];
  who: Who;
  best: number;
  last: { n: number; metres: number } | null;
  dailyPlayed: boolean;
  round: RoundView | null;
}

const V = 'meme';
const other = (w: Who): Who => (w === 0 ? 1 : 0);
const gallery = new URLSearchParams(location.search).get('gallery');

let f: Frame;
let linked: Linked;
let view: View;
let stopPoll: (() => void) | null = null;
let seenRound = '';
const seen = new Set<string>();
let spokenOut = loadSpoken();

const api = (action: string, extra: Record<string, unknown> = {}): Promise<View> =>
  gallery ? Promise.resolve(sample(gallery)) : vpost<View>(V, action, { key: linked.key, who: linked.who, ...extra });
const nm = (w: Who) => esc(view?.names[w] ?? linked.names[w]);
const me = () => linked.who;

function loadSpoken() {
  try {
    return localStorage.getItem('parisillion:meme-spoken') === '1';
  } catch {
    return false;
  }
}
function saveSpoken(on: boolean) {
  spokenOut = on;
  try {
    localStorage.setItem('parisillion:meme-spoken', on ? '1' : '0');
  } catch {
    /* memory only */
  }
}

function setScreen(s: string) {
  document.body.dataset.screen = s;
}
function stopPolling() {
  stopPoll?.();
  stopPoll = null;
}
function errorTo(e: unknown) {
  const msg = e instanceof Error ? e.message : 'Something went wrong. Try again.';
  const el = f.main.querySelector('.v-error');
  if (el) el.textContent = msg;
  else f.announce(msg);
  if (e instanceof ApiError && e.extra?.stale) setTimeout(() => refresh(), 700);
}

async function start() {
  f = frame({ variant: V, title: 'Même Mot' });
  scene.set({ sky: 0.55, lights: 0.5, height: 0, marker: false, camera: 'wide', animate: false });
  scene.ambient(true);
  if (gallery) {
    linked = { key: 'SAMPLE00', who: 0, names: ['Léa', 'Max'], shared: false };
    document.querySelector('.v-mode')!.textContent = 'Même Mot · sample';
    view = sample(gallery);
    return galleryScreen(gallery);
  }
  linked = await ensureCouple(f, {
    heading: 'Même Mot',
    body: 'Say the same word at the same time. Rare matches score more, and a miss turns your two words into the next prompt.',
    example: '“A breakfast.” You both type chai. Match on the first try.',
  });
  await lobby();
}

async function refresh() {
  try {
    view = await api('state');
  } catch (e) {
    return errorTo(e);
  }
  route();
}

/** Marks everything already decided as seen when a round is first opened here. */
function catchUp(r: RoundView) {
  if (seenRound === r.id) return;
  seenRound = r.id;
  seen.clear();
  r.items.forEach((it, p) =>
    it.tries.forEach((tr, t) => {
      if (tr.verdict && tr.theirs !== null) seen.add(`${p}:${t}`);
      if (tr.theirRuling !== null) seen.add(`${p}:${t}:ruled`);
    }),
  );
}

// ---------- lobby ----------

async function lobby() {
  stopPolling();
  setScreen('lobby');
  scene.ambient(true);
  try {
    view = await api('state');
  } catch (e) {
    f.render(`<section class="v-card"><h2 class="v-h2">Même Mot</h2><p class="v-error" role="alert"></p><div class="v-actions"><button class="v-btn v-primary" data-k="retry">Try again</button></div></section>`);
    errorTo(e);
    f.main.querySelector('[data-k="retry"]')!.addEventListener('click', () => lobby());
    return;
  }
  const r = view.round;
  const open = !!r?.at;
  const status = open ? `Round ${r!.n} is under way.` : view.dailyPlayed ? 'Free play: fresh prompts each round.' : 'Today’s prompts are ready. Every couple gets the same six today.';
  f.render(`
    <section class="v-card mm-lobby">
      <p class="v-kicker">${nm(0)} &amp; ${nm(1)}</p>
      <h2 class="v-h2">Même Mot</h2>
      <p class="v-body">${esc(status)}</p>
      ${view.last ? `<p class="mm-scores"><span>Last round <b>${view.last.metres}&#8202;m</b></span><span>Best <b>${view.best}&#8202;m</b></span></p>` : ''}
      <div class="v-actions v-stack">
        <button class="v-btn v-primary" data-k="go">${open ? 'Continue round ' + r!.n : 'New round'}</button>
        ${r?.summary ? `<button class="v-btn v-secondary" data-k="again">See round ${r.n} again</button>` : ''}
      </div>
      ${open ? '' : `<label class="mm-check"><input type="checkbox" data-k="spoken" ${spokenOut || linked.shared ? 'checked' : ''}> One phone: say it out loud</label>`}
      <details class="mm-how">
        <summary>How to play</summary>
        <ul>
          <li>Six prompts a round, like “A city” or “A smell”.</li>
          <li>You both type one word at the same time, trying to type the same thing.</li>
          <li>Match and you score. A rare match scores more: anyone can match on Paris.</li>
          <li>Miss, and your two words become the next prompt. Meet in the middle. Three tries.</li>
          <li>One shared total. Then you climb the tower together.</li>
        </ul>
      </details>
    </section>`);
  f.main.querySelector('[data-k="go"]')!.addEventListener('click', async (e) => {
    const b = e.currentTarget as HTMLButtonElement;
    b.disabled = true;
    try {
      const spoken = !!f.main.querySelector<HTMLInputElement>('[data-k="spoken"]')?.checked;
      if (!open) saveSpoken(spoken);
      view = open ? view : await api('new', { spoken });
      route();
    } catch (err) {
      b.disabled = false;
      errorTo(err);
    }
  });
  f.main.querySelector('[data-k="again"]')?.addEventListener('click', () => summary());
  f.main.querySelector<HTMLInputElement>('[data-k="spoken"]')?.addEventListener('change', (e) => {
    const on = (e.target as HTMLInputElement).checked;
    saveSpoken(on);
    if (on !== linked.shared) {
      linked = { ...linked, shared: on };
      device.update(linked.key, { shared: on });
    }
  });
}

// ---------- routing: what this phone should show now ----------

function route() {
  stopPolling();
  const r = view.round;
  if (!r) return lobby();
  catchUp(r);
  if (r.spoken) return r.at ? spokenPrompt() : summary();
  // 1. a flip or a ruling result this phone hasn't shown yet
  for (let p = 0; p < r.items.length; p++)
    for (let t = 0; t < r.items[p].tries.length; t++) {
      const tr = r.items[p].tries[t];
      if (tr.verdict && tr.mine && tr.theirs && !seen.has(`${p}:${t}`)) return flip(p, t);
      if (tr.verdict === 'near' && tr.theirRuling !== null && !seen.has(`${p}:${t}:ruled`)) return ruled(p, t);
    }
  if (!r.at) return summary();
  const { p, t } = r.at;
  const tr = r.items[p].tries[t];
  if (tr.verdict === 'near') return tr.myRuling === null ? flip(p, t, true) : waiting('ruling');
  if (!tr.mine) return promptScreen(p, t);
  return waiting('word');
}

function trail(it: ItemView, t: number) {
  if (t === 0) return '';
  const steps = it.tries.slice(0, t).map((x) => (x.mine && x.theirs ? `${esc(x.mine)} / ${esc(x.theirs)}` : 'two words'));
  return `<p class="mm-trail">${esc(it.prompt)} → ${steps.join(' → ')}</p>`;
}

function header(p: number, t: number) {
  return `<div class="mm-top"><span class="v-kicker">Prompt ${p + 1} of 6${t ? ` · try ${t + 1} of 3` : ''}</span>${pips(p)}</div>`;
}

function pips(p: number) {
  const r = view.round!;
  return `<ol class="pips small mm-progress" aria-hidden="true">${r.items.map((it, k) => `<li class="pip ${it.result ? 'tier-' + it.result.tier : k === p ? 'mm-now' : ''}"></li>`).join('')}</ol>`;
}

// ---------- two phones ----------

function promptScreen(p: number, t: number, error = '') {
  const r = view.round!;
  const it = r.items[p];
  const tr = it.tries[t];
  setScreen('prompt');
  scene.ambient(false);
  f.render(`
    <section class="v-card mm-card">
      ${header(p, t)}
      ${trail(it, t)}
      <p class="mm-prompt${t ? ' mm-meet' : ''}">${esc(tr.prompt)}</p>
      ${t ? '<p class="mm-sub">Meet in the middle: what links them?</p>' : ''}
      <form class="v-form mm-form" novalidate>
        <label class="sr-only" for="mm-word">Your word</label>
        <input class="v-input mm-input" id="mm-word" maxlength="${MM_WORD_MAX}" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="send" placeholder="One word or a short phrase">
        <p class="v-error" role="alert">${esc(error)}</p>
        <div class="v-actions"><button class="v-btn v-quiet" type="button" data-k="lobby">Later</button><button class="v-btn v-primary mm-lock" type="submit">Lock it in</button></div>
      </form>
      <p class="mm-them">${tr.theirsIn ? `${nm(other(me()))} has locked in.` : `${nm(other(me()))} is thinking…`}</p>
    </section>`);
  const input = f.main.querySelector<HTMLInputElement>('#mm-word')!;
  input.focus({ preventScroll: true });
  f.main.querySelector('[data-k="lobby"]')!.addEventListener('click', () => lobby());
  f.main.querySelector('form')!.addEventListener('submit', async (e) => {
    e.preventDefault();
    const word = input.value.replace(/\s+/g, ' ').trim();
    if (!word) return void (f.main.querySelector('.v-error')!.textContent = 'Type a word first.');
    const btn = f.main.querySelector<HTMLButtonElement>('.mm-lock')!;
    btn.disabled = true;
    try {
      view = await api('word', { round: r.id, p, t, word });
      route();
    } catch (err) {
      btn.disabled = false;
      errorTo(err);
    }
  });
  // keep the partner line live while typing
  stopPoll = poll(async () => {
    const v = await api('state');
    const nt = v.round?.items[p]?.tries[t];
    if (!v.round || v.round.id !== r.id || !nt) return;
    const line = f.main.querySelector('.mm-them');
    if (line && nt.theirsIn) line.textContent = `${view.names[other(me())]} has locked in.`;
    if (!v.round.at || v.round.at.p !== p || v.round.at.t !== t) (view = v), route();
  }, 2000);
}

function waiting(what: 'word' | 'ruling') {
  const r = view.round!;
  const { p, t } = r.at!;
  const tr = r.items[p].tries[t];
  setScreen('waiting');
  f.render(`
    <section class="v-card mm-card">
      ${header(p, t)}
      <p class="mm-prompt mm-small">${esc(tr.prompt)}</p>
      <p class="mm-locked">You said <b>${esc(tr.mine ?? '')}</b>${what === 'ruling' ? ` and ruled <b>${tr.myRuling ? 'ça compte' : 'non'}</b>` : ''}.</p>
      <p class="v-wait">Waiting for ${nm(other(me()))}…</p>
      <div class="v-actions"><button class="v-btn v-quiet" data-k="lobby">Lobby</button></div>
    </section>`);
  f.main.querySelector('[data-k="lobby"]')!.addEventListener('click', () => lobby());
  stopPoll = poll(async () => {
    const v = await api('state');
    if (JSON.stringify(v.round) !== JSON.stringify(view.round)) {
      view = v;
      route();
    }
  }, 1600);
}

/** Both words turn over together. A near pair asks the couple; a match pops its tier. */
function flip(p: number, t: number, ruleOnly = false) {
  const r = view.round!;
  const it = r.items[p];
  const tr = it.tries[t];
  setScreen('flip');
  const mine = tr.mine ?? '';
  const theirs = tr.theirs ?? '';
  const isLast = t === 2;
  const res = it.result;
  const outcome =
    tr.verdict === 'match'
      ? tierBlock(res, p, t)
      : tr.verdict === 'near'
        ? `<div class="mm-rule">
             <p class="mm-q">${tr.why === 'ai' ? 'Same thing?' : 'Close!'} Does it count?</p>
             <div class="v-actions v-pair"><button class="v-btn v-secondary" data-rule="0">Non</button><button class="v-btn v-primary" data-rule="1">Ça compte</button></div>
             <p class="v-error" role="alert"></p>
           </div>`
        : `<div class="mm-miss"><p class="mm-q">${isLast ? 'No match this time.' : `Try ${t + 2} of 3: meet in the middle.`}</p>${isLast ? `<p class="mm-tier tier-far">${TIERS.far.name} <span>+${TIERS.far.points}</span></p>` : ''}</div>`;
  f.render(`
    <section class="v-card mm-card mm-flip${ruleOnly ? ' is-open' : ''}">
      ${header(p, t)}
      <p class="mm-prompt mm-small">${esc(tr.prompt)}</p>
      <div class="mm-pair">
        <div class="mm-word"><span class="mm-who">${nm(me())}</span><b class="mm-face">${esc(mine)}</b></div>
        <div class="mm-word"><span class="mm-who">${nm(other(me()))}</span><b class="mm-face">${esc(theirs)}</b></div>
        <p class="mm-count" aria-hidden="true"></p>
      </div>
      <div class="mm-outcome">${outcome}</div>
      ${tr.verdict === 'near' ? '' : `<div class="v-actions mm-next"><button class="v-btn v-primary" data-k="next">${nextLabel(r, p, t)}</button></div>`}
    </section>`);
  const card = f.main.querySelector('.mm-flip')!;
  const reveal = () => {
    card.classList.add('is-open');
    f.announce(`${view.names[other(me())]} said ${theirs}.`);
    if (tr.verdict === 'match' && res) celebrate(res, t);
  };
  if (ruleOnly || matchMedia('(prefers-reduced-motion: reduce)').matches) reveal();
  else countdown(card.querySelector('.mm-count')!, reveal);
  f.main.querySelectorAll<HTMLButtonElement>('[data-rule]').forEach((b) =>
    b.addEventListener('click', async () => {
      f.main.querySelectorAll<HTMLButtonElement>('[data-rule]').forEach((x) => (x.disabled = true));
      try {
        view = await api('rule', { round: r.id, p, t, counts: b.dataset.rule === '1' });
        seen.add(`${p}:${t}`);
        route();
      } catch (err) {
        f.main.querySelectorAll<HTMLButtonElement>('[data-rule]').forEach((x) => (x.disabled = false));
        errorTo(err);
      }
    }),
  );
  f.main.querySelector('[data-k="next"]')?.addEventListener('click', () => {
    seen.add(`${p}:${t}`);
    route();
  });
}

function ruled(p: number, t: number) {
  const r = view.round!;
  const it = r.items[p];
  const tr = it.tries[t];
  setScreen('ruled');
  const counted = tr.myRuling && tr.theirRuling;
  f.render(`
    <section class="v-card mm-card mm-flip is-open">
      ${header(p, t)}
      <p class="mm-prompt mm-small">${esc(tr.mine ?? '')} / ${esc(tr.theirs ?? '')}</p>
      <div class="mm-outcome">${
        counted
          ? `<p class="mm-q">You both said it counts.</p>${tierBlock(it.result, p, t)}`
          : `<p class="mm-q">${tr.theirRuling === false ? `${nm(other(me()))} says it doesn’t count.` : 'You said it doesn’t count.'}</p><p class="mm-sub">${t === 2 ? 'No match this time.' : `Try ${t + 2} of 3: meet in the middle.`}</p>`
      }</div>
      <div class="v-actions mm-next"><button class="v-btn v-primary" data-k="next">${nextLabel(r, p, t)}</button></div>
    </section>`);
  if (counted && it.result) celebrate(it.result, t);
  f.main.querySelector('[data-k="next"]')!.addEventListener('click', () => {
    seen.add(`${p}:${t}:ruled`);
    route();
  });
}

function nextLabel(r: RoundView, p: number, t: number) {
  const it = r.items[p];
  if (it.result && p === r.items.length - 1) return 'See how high we climbed';
  if (it.result || t === 2) return 'Next prompt';
  return 'Try again';
}

function tierBlock(res: Result | null, _p: number, t: number) {
  if (!res) return '';
  const tier = TIERS[res.tier];
  const why =
    t > 0 ? (t === 1 ? 'Matched on the second try.' : 'Matched on the third try.') : res.fits === false ? 'A match, but it doesn’t really fit the prompt.' : res.rarity === 'rare' ? 'A rare match. That one’s yours.' : res.rarity === 'uncommon' ? 'Not the first thing most people say.' : 'A classic. Most people would say it.';
  return `<p class="mm-tier tier-${res.tier}">${tier.name} <span>+${tier.points}</span></p><p class="mm-sub">${why}</p>`;
}

/** The app's biggest moment: a rare first-try match lights the city. */
function celebrate(res: Result, t: number) {
  if (t === 0 && res.tier === 'same') {
    scene.set({ lights: 1, cascade: true });
    setTimeout(() => scene.set({ lights: 0.5 }), 3500);
    f.main.querySelector('.mm-flip')?.classList.add('is-rare');
  }
}

function countdown(el: Element, done: () => void) {
  let n = 3;
  el.textContent = String(n);
  const tick = setInterval(() => {
    n -= 1;
    if (n > 0) el.textContent = String(n);
    else {
      clearInterval(tick);
      el.textContent = '';
      done();
    }
  }, 420);
}

// ---------- one phone, out loud ----------

function spokenPrompt() {
  const r = view.round!;
  const { p, t } = r.at!;
  const it = r.items[p];
  const tr = it.tries[t];
  setScreen('spoken');
  scene.ambient(false);
  f.render(`
    <section class="v-card mm-card">
      ${header(p, t)}
      ${trail(it, t)}
      <p class="mm-prompt${t ? ' mm-meet' : ''}">${esc(tr.prompt)}</p>
      <p class="mm-sub">${t ? 'What links them? ' : ''}Think of a word. On “go”, both say it out loud.</p>
      <p class="mm-count mm-big" aria-live="polite"></p>
      <div class="v-actions v-stack mm-go"><button class="v-btn v-primary" data-k="go">3, 2, 1…</button></div>
      <div class="mm-calls" hidden>
        <p class="mm-q">What happened?</p>
        <div class="mm-three">
          <button class="v-btn v-secondary" data-call="miss">Miss</button>
          <button class="v-btn v-secondary" data-call="close">Close</button>
          <button class="v-btn v-primary" data-call="match">Match!</button>
        </div>
      </div>
      <div class="v-actions"><button class="v-btn v-quiet" data-k="lobby">Lobby</button></div>
    </section>`);
  f.main.querySelector('[data-k="lobby"]')!.addEventListener('click', () => lobby());
  f.main.querySelector('[data-k="go"]')!.addEventListener('click', (e) => {
    (e.currentTarget as HTMLElement).parentElement!.hidden = true;
    const el = f.main.querySelector('.mm-count')!;
    const show = () => {
      el.textContent = 'Go!';
      f.main.querySelector<HTMLElement>('.mm-calls')!.hidden = false;
    };
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) show();
    else countdown(el, show);
  });
  f.main.querySelectorAll<HTMLButtonElement>('[data-call]').forEach((b) => b.addEventListener('click', () => spokenDetail(b.dataset.call as 'match' | 'close' | 'miss')));
}

function spokenDetail(outcome: 'match' | 'close' | 'miss') {
  const r = view.round!;
  const { p, t } = r.at!;
  setScreen('spoken-detail');
  const miss = outcome === 'miss';
  f.render(`
    <section class="v-card mm-card">
      ${header(p, t)}
      <p class="mm-q">${miss ? 'What did you each say?' : outcome === 'close' ? 'Close counts, one step lower. What was the word?' : 'Match! What was the word?'}</p>
      <form class="v-form" novalidate>
        ${
          miss
            ? `<label class="v-label" for="w0">${nm(0)} said</label><input class="v-input" id="w0" maxlength="${MM_WORD_MAX}" autocomplete="off">
               <label class="v-label" for="w1">${nm(1)} said</label><input class="v-input" id="w1" maxlength="${MM_WORD_MAX}" autocomplete="off">
               <p class="mm-sub">Your two words make the next prompt.</p>`
            : `<label class="v-label" for="w0">The word</label><input class="v-input" id="w0" maxlength="${MM_WORD_MAX}" autocomplete="off">`
        }
        <p class="v-error" role="alert"></p>
        <div class="v-actions">
          <button class="v-btn v-quiet" type="button" data-k="skip">${miss ? 'Skip typing' : 'Back'}</button>
          <button class="v-btn v-primary" type="submit">Save</button>
        </div>
      </form>
    </section>`);
  const val = (id: string) => f.main.querySelector<HTMLInputElement>(`#${id}`)?.value.replace(/\s+/g, ' ').trim() ?? '';
  f.main.querySelector<HTMLInputElement>('#w0')!.focus();
  const send = async (body: Record<string, unknown>) => {
    try {
      const before = view.round!.items[p];
      view = await api('call', { round: r.id, p, t, outcome, ...body });
      const after = view.round!.items[p];
      if (after.result && !before.result) return spokenResult(p, t);
      route();
    } catch (err) {
      errorTo(err);
    }
  };
  f.main.querySelector('[data-k="skip"]')!.addEventListener('click', () => (miss ? send({}) : spokenPrompt()));
  f.main.querySelector('form')!.addEventListener('submit', (e) => {
    e.preventDefault();
    if (miss) {
      const a = val('w0');
      const b = val('w1');
      if (!a || !b) return void (f.main.querySelector('.v-error')!.textContent = 'Type both words, or skip.');
      send({ words: [a, b] });
    } else {
      const w = val('w0');
      if (!w) return void (f.main.querySelector('.v-error')!.textContent = 'Type the word you both said.');
      send({ word: w });
    }
  });
}

function spokenResult(p: number, t: number) {
  const r = view.round!;
  const it = r.items[p];
  setScreen('flip');
  f.render(`
    <section class="v-card mm-card mm-flip is-open">
      ${header(p, t)}
      <p class="mm-prompt mm-small">${esc(it.tries[t].prompt)}</p>
      ${it.result?.word ? `<p class="mm-matched">${esc(it.result.word)}</p>` : ''}
      <div class="mm-outcome">${it.result?.word ? tierBlock(it.result, p, t) : `<p class="mm-q">No match this time.</p><p class="mm-tier tier-far">${TIERS.far.name} <span>+${TIERS.far.points}</span></p>`}</div>
      <div class="v-actions mm-next"><button class="v-btn v-primary" data-k="next">${p === r.items.length - 1 ? 'See how high we climbed' : 'Next prompt'}</button></div>
    </section>`);
  if (it.result) celebrate(it.result, t);
  f.main.querySelector('[data-k="next"]')!.addEventListener('click', () => route());
}

// ---------- summary ----------

function summary() {
  stopPolling();
  const r = view.round!;
  const s = r.summary ?? { total: r.total, metres: 0, rating: '', date: Date.now() };
  setScreen('summary');
  const tiers = r.items.map((it) => it.result?.tier ?? 'zut');
  f.render(`
    <section class="v-card mm-summary">
      <p class="v-kicker">Round ${r.n} · together</p>
      <p class="mm-metres"><span class="mm-count-up">0</span>&#8202;m</p>
      <p class="v-body">Up to ${landmarkFor(s.metres)}. ${esc(s.rating)}</p>
      <ol class="pips mm-sumpips" aria-label="${tiers.map((t) => TIERS[t].name).join(', ')}">${tiers.map((t) => `<li class="pip tier-${t}"></li>`).join('')}</ol>
      <details class="mm-trailbox"${matchMedia('(min-width: 900px)').matches ? ' open' : ''}>
        <summary>Your six trails</summary>
        <ol class="mm-trails">
        ${r.items
          .map((it) => {
            const words = it.tries.map((x) => (x.mine && x.theirs ? (x.verdict === 'match' || (x.verdict === 'near' && x.myRuling && x.theirRuling) ? esc(it.result?.word ?? x.mine) : `${esc(x.mine)} / ${esc(x.theirs)}`) : '…'));
            return `<li><span class="mm-tp">${esc(it.prompt)}</span><span class="mm-tw">→ ${words.join(' → ')}</span><i class="pip tier-${it.result?.tier ?? 'zut'}" title="${it.result ? TIERS[it.result.tier].name : ''}"></i></li>`;
          })
          .join('')}
        </ol>
      </details>
      <div class="v-actions v-stack">
        <button class="v-btn v-primary" data-k="new">New round</button>
        <button class="v-btn v-secondary" data-k="copy">Copy result</button>
        <button class="v-btn v-quiet" data-k="lobby">Lobby</button>
      </div>
      <p class="v-hint" role="status"></p>
    </section>`);
  const pct = s.total / r.max;
  scene.ambient(false);
  scene.set({ sky: 0.3 + 0.6 * pct, height: 0, marker: true, animate: false, camera: 'tower' });
  setTimeout(() => scene.set({ height: s.metres, lights: 0.15 + 0.85 * pct, cascade: true }), 300);
  countUp(f.main.querySelector('.mm-count-up')!, s.metres);
  f.main.querySelector('[data-k="new"]')!.addEventListener('click', async () => {
    try {
      view = await api('new', { spoken: spokenOut });
      scene.set({ height: 0, camera: 'wide', marker: false });
      route();
    } catch (e) {
      errorTo(e);
    }
  });
  f.main.querySelector('[data-k="copy"]')!.addEventListener('click', async () => {
    const text = shareCard('Même Mot', new Date(s.date), tiers, s.metres);
    const hint = f.main.querySelector('.v-hint')!;
    try {
      await navigator.clipboard.writeText(text);
      hint.textContent = 'Result copied. No words or names in it.';
    } catch {
      hint.textContent = text;
    }
  });
  f.main.querySelector('[data-k="lobby"]')!.addEventListener('click', () => {
    scene.set({ camera: 'wide', marker: false });
    lobby();
  });
}

function countUp(el: Element, to: number) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return void (el.textContent = String(to));
  const t0 = performance.now();
  const tick = (t: number) => {
    const k = Math.max(0, Math.min(1, (t - t0) / 2200));
    el.textContent = String(Math.round(to * (1 - Math.pow(1 - k, 3))));
    if (k < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

// ---------- sample data (?gallery=) ----------

function sample(screen: string): View {
  const T = (prompt: string, mine: string | null, theirs: string | null, verdict: TryView['verdict'], extra: Partial<TryView> = {}): TryView => ({
    prompt,
    mine,
    theirs,
    theirsIn: theirs !== null,
    verdict,
    why: null,
    myRuling: null,
    theirRuling: null,
    theirRulingIn: false,
    ...extra,
  });
  const done: ItemView[] = [
    { prompt: 'A city', result: { tier: 'same', word: 'Bangalore', rarity: 'rare', fits: true }, tries: [T('A city', 'Bangalore', 'bangalore', 'match')] },
    { prompt: 'A smell', result: { tier: 'warm', word: 'coffee' }, tries: [T('A smell', 'filter coffee', 'rain', 'miss'), T('filter coffee + rain', 'coffee', 'coffee', 'match')] },
    { prompt: 'A drink', result: { tier: 'close', word: 'masala chai', rarity: 'uncommon', fits: true }, tries: [T('A drink', 'chai', 'masala chai', 'near', { why: 'contains', myRuling: true, theirRuling: true, theirRulingIn: true })] },
    { prompt: 'Something yellow', result: { tier: 'far', word: null }, tries: [T('Something yellow', 'banana', 'sun', 'miss'), T('banana + sun', 'beach', 'summer', 'miss'), T('beach + summer', 'Goa', 'holiday', 'miss')] },
    { prompt: 'A place we’ve been together', result: { tier: 'warm', word: 'Lisbon', rarity: 'common', fits: true }, tries: [T('A place we’ve been together', 'Lisbon', 'Lisbon', 'match')] },
    { prompt: 'A dessert', result: { tier: 'lukewarm', word: 'tiramisu' }, tries: [T('A dessert', 'cake', 'gelato', 'miss'), T('cake + gelato', 'Italy', 'cafe', 'miss'), T('Italy + cafe', 'tiramisu', 'tiramisu', 'match')] },
  ];
  const items: ItemView[] = done.map((x) => structuredClone(x));
  let at: RoundView['at'] = null;
  if (screen !== 'summary') {
    for (let k = 3; k < 6; k++) items[k] = { prompt: done[k].prompt, result: null, tries: [T(done[k].prompt, null, null, null)] };
    at = { p: 3, t: 0 };
    if (screen === 'meet') (items[3].tries = [T('Something yellow', 'banana', 'sun', 'miss'), T('banana + sun', null, null, null, { theirsIn: true })]), (at = { p: 3, t: 1 });
    if (screen === 'near') (items[3].tries = [T('Something yellow', 'mango', 'mangoes', 'near', { why: 'contains' })]);
    if (screen === 'rare') (items[2] = { ...done[0], prompt: 'A drink', tries: [T('A drink', 'Bangalore', 'Bangalore', 'match')] }), (at = { p: 3, t: 0 });
  }
  const total = items.reduce((s, it) => s + (it.result ? TIERS[it.result.tier].points : 0), 0);
  return {
    names: ['Léa', 'Max'],
    who: 0,
    best: 240,
    last: { n: 3, metres: 190 },
    dailyPlayed: true,
    round: {
      id: 'sample',
      n: 4,
      daily: false,
      spoken: screen.startsWith('spoken'),
      at,
      items,
      total,
      max: 600,
      summary: at ? null : { total, metres: Math.round((330 * total) / 600), rating: 'On the same street.', date: Date.now() },
    },
  };
}

/** Sample mode: shows one screen with made-up data, no server. */
function galleryScreen(g: string) {
  const r = view.round!;
  seenRound = r.id;
  r.items.forEach((it, p) => it.tries.forEach((_, t) => (seen.add(`${p}:${t}`), seen.add(`${p}:${t}:ruled`))));
  if (g === 'lobby') return lobby();
  if (g === 'summary') return summary();
  if (g === 'rare') return flip(0, 0);
  if (g === 'match') return flip(1, 1);
  if (g === 'ruled') return ruled(2, 0);
  if (g === 'miss') return view = sample('summary'), flip(3, 0);
  if (g === 'miss-last') return view = sample('summary'), flip(3, 2);
  if (g === 'near') return flip(3, 0, true);
  if (g === 'waiting') return (r.items[3].tries[0].mine = 'lemon'), waiting('word');
  if (g === 'spoken-detail') return spokenDetail('miss');
  return route();
}

start();
