// Duo on the client (IDEATION.md §6). Both answer and guess at once, then the
// reveal: the AI makes a first call on each guess and the person whose answer it
// is decides. On one phone: A plays, one hand-over, B plays, reveal together.

import { DUO_CALLS, DUO_Q, DUO_WHY_MAX } from '../../shared/duo';
import { LIMITS } from '../../shared/game';
import { landmarkFor, shareCard, TIERS, type TierKey } from '../../shared/variants';
import { ApiError, device, ensureCouple, esc, frame, poll, scene, vpost, type Frame, type Linked } from '../kit';
import './duo.css';

type Who = 0 | 1;
type Call = (typeof DUO_CALLS)[number]['tier'];
interface Pair {
  i: number;
  answerer: Who;
  answer: string;
  why: string;
  guess: string;
  ai: { tier: Call; note: string; sure: boolean } | null;
  call: TierKey | null;
  final: TierKey | null;
}
interface RoundView {
  id: string;
  n: number;
  phase: 'play' | 'judging' | 'rule' | 'done';
  questions: { id: string; kind: string; forMe: string; forThem: string }[];
  mine: { answers: string[]; guesses: string[]; whys: string[] } | null;
  played: [boolean, boolean];
  ruled: [boolean, boolean];
  autoCalls: [boolean, boolean];
  pairs: Pair[] | null;
  aiResting: boolean;
  canUseAi: boolean;
  waitSeconds: number;
  judgedAt: number | null;
  max: number;
  summary: null | { total: number; metres: number; by: [number, number]; rating: string; date: number };
}
interface View {
  names: [string, string];
  who: Who;
  best: number;
  last: { n: number; metres: number } | null;
  round: RoundView | null;
}
interface Draft {
  answers: string[];
  guesses: string[];
  whys: string[];
}

const V = 'duo';
const other = (w: Who): Who => (w === 0 ? 1 : 0);
const gallery = new URLSearchParams(location.search).get('gallery');
const ORDER: TierKey[] = ['same', 'close', 'warm', 'lukewarm', 'far', 'zut'];
const LABEL = Object.fromEntries(DUO_CALLS.map((c) => [c.tier, c.label])) as Record<Call, string>;

let f: Frame;
let linked: Linked;
let view: View;
let holder: Who = 0;
let stopPoll: (() => void) | null = null;
/** The calls being made on this phone, by answerer then question. */
let calls: [(TierKey | null)[], (TierKey | null)[]] = [[], []];

const api = (action: string, extra: Record<string, unknown> = {}, who: Who = holder): Promise<View> =>
  gallery ? Promise.resolve(sample(gallery)) : vpost<View>(V, action, { key: linked.key, who, ...extra });
const name = (w: Who) => esc(view?.names[w] ?? linked.names[w]);
const setScreen = (s: string) => (document.body.dataset.screen = s);
function stopPolling() {
  stopPoll?.();
  stopPoll = null;
}
function fail(e: unknown) {
  const msg = e instanceof Error ? e.message : 'Something went wrong. Try again.';
  const el = f.main.querySelector('.v-error');
  if (el) el.textContent = msg;
  else f.announce(msg);
  if (e instanceof ApiError && e.extra?.stale) setTimeout(() => go(), 800);
}

// ---------- drafts survive a reload ----------

const draftKey = (r: RoundView, w: Who) => `parisillion:duo:${r.id}:${w}`;
function loadDraft(r: RoundView, w: Who): Draft {
  try {
    const d = JSON.parse(localStorage.getItem(draftKey(r, w)) ?? 'null');
    if (d && Array.isArray(d.answers)) return d;
  } catch {
    /* fresh */
  }
  return { answers: Array(DUO_Q).fill(''), guesses: Array(DUO_Q).fill(''), whys: Array(DUO_Q).fill('') };
}
function saveDraft(r: RoundView, w: Who, d: Draft) {
  try {
    localStorage.setItem(draftKey(r, w), JSON.stringify(d));
  } catch {
    /* memory only */
  }
}
function dropDraft(r: RoundView, w: Who) {
  try {
    localStorage.removeItem(draftKey(r, w));
  } catch {
    /* fine */
  }
}

// ---------- start ----------

async function start() {
  f = frame({ variant: V, title: 'Duo' });
  scene.set({ sky: 0.5, lights: 0.5, height: 0, marker: false, camera: 'wide', animate: false });
  scene.ambient(true);
  if (gallery) {
    linked = { key: 'SAMPLE00', who: 0, names: ['Léa', 'Max'], shared: gallery.includes('shared') };
    holder = 0;
    document.querySelector('.v-mode')!.textContent = 'Duo · sample';
    view = sample(gallery);
    return galleryScreen(gallery);
  }
  linked = await ensureCouple(f, {
    heading: 'Duo',
    body: 'The classic game, faster. Answer about yourself and guess your person at the same time, then reveal together. You decide what counts as close.',
    example: '“Your comfort meal?” You said pad thai, they guessed noodles. Close enough? You decide.',
  });
  holder = linked.who;
  await lobby();
}

async function lobby() {
  stopPolling();
  setScreen('lobby');
  scene.ambient(true);
  holder = linked.who;
  try {
    view = await api('state');
  } catch (e) {
    f.render(`<section class="v-card"><h2 class="v-h2">Duo</h2><p class="v-error" role="alert"></p><div class="v-actions"><button class="v-btn v-primary" data-k="retry">Try again</button></div></section>`);
    fail(e);
    f.main.querySelector('[data-k="retry"]')!.addEventListener('click', () => lobby());
    return;
  }
  const r = view.round;
  const open = r && r.phase !== 'done';
  f.render(`
    <section class="v-card du-lobby">
      <p class="v-kicker">${name(0)} &amp; ${name(1)}</p>
      <h2 class="v-h2">Duo</h2>
      <p class="v-body">${open ? `Round ${r!.n} is under way.` : 'Five questions. You both play at once, then reveal together.'}</p>
      ${view.last ? `<p class="du-scores"><span>Last round <b>${view.last.metres}&#8202;m</b></span><span>Best <b>${view.best}&#8202;m</b></span></p>` : ''}
      <div class="v-actions v-stack">
        <button class="v-btn v-primary" data-k="go">${open ? 'Continue round ' + r!.n : 'New round'}</button>
        ${r?.phase === 'done' ? `<button class="v-btn v-secondary" data-k="again">See round ${r.n} again</button>` : ''}
      </div>
      <label class="du-check"><input type="checkbox" data-k="shared" ${linked.shared ? 'checked' : ''}> We’re sharing one phone</label>
      <details class="du-how">
        <summary>How to play</summary>
        <ul>
          <li>Five questions a round.</li>
          <li>For each one, type your own answer and your guess at your person’s answer, on the same screen. You can add a line on why.</li>
          <li>When you’re both in, everything is revealed together. The AI makes a first call on each guess, and the person whose answer it was has the final say.</li>
          <li>One shared total climbs the tower.</li>
        </ul>
      </details>
    </section>`);
  f.main.querySelector('[data-k="go"]')!.addEventListener('click', async (e) => {
    const b = e.currentTarget as HTMLButtonElement;
    b.disabled = true;
    try {
      if (!open) view = await api('new');
      await go(false);
    } catch (err) {
      b.disabled = false;
      fail(err);
    }
  });
  f.main.querySelector('[data-k="again"]')?.addEventListener('click', () => summary());
  f.main.querySelector<HTMLInputElement>('[data-k="shared"]')!.addEventListener('change', (e) => {
    const shared = (e.target as HTMLInputElement).checked;
    linked = { ...linked, shared };
    device.update(linked.key, { shared });
  });
}

// ---------- who acts next ----------

async function go(fetch = true): Promise<void> {
  stopPolling();
  if (fetch) view = await api('state', {}, holder);
  const r = view.round;
  if (!r) return lobby();
  if (r.phase === 'done') return summary();
  if (r.phase === 'play') {
    if (!r.played[holder]) return playScreen(0);
    if (linked.shared && !r.played[other(holder)]) return cover(other(holder));
    return waiting('play');
  }
  if (r.phase === 'judging') return waiting('judging');
  // rule
  const needs: Who[] = linked.shared ? ([0, 1] as Who[]).filter((w) => !r.ruled[w]) : r.ruled[holder] ? [] : [holder];
  if (needs.length) return reveal(0);
  return waiting('rule');
}

function cover(next: Who) {
  setScreen('cover');
  f.render(`
    <section class="v-card">
      <p class="v-kicker">One phone</p>
      <h2 class="v-h2">Hand it to ${name(next)}</h2>
      <p class="v-body">${name(other(next))}, no peeking: the next screens are ${name(next)}’s answers and guesses.</p>
      <div class="v-actions v-stack"><button class="v-btn v-primary" data-k="ready">I’m ${name(next)}</button></div>
    </section>`);
  f.main.querySelector('[data-k="ready"]')!.addEventListener('click', () => {
    holder = next;
    go();
  });
}

// ---------- play: your answer and your guess ----------

function dots(i: number) {
  return `<ol class="du-dots" aria-hidden="true">${Array.from({ length: DUO_Q }, (_, k) => `<li class="${k < i ? 'done' : k === i ? 'now' : ''}"></li>`).join('')}</ol>`;
}

function playScreen(i: number, error = '') {
  const r = view.round!;
  const q = r.questions[i];
  const d = loadDraft(r, holder);
  const p = other(holder);
  const last = i === DUO_Q - 1;
  const showWhy = !!d.whys[i];
  setScreen('play');
  scene.ambient(false);
  f.render(`
    <section class="v-card du-card">
      <div class="du-top"><span class="v-kicker">${linked.shared ? `${name(holder)} · ` : ''}Question ${i + 1} of ${DUO_Q}</span>${dots(i)}</div>
      <form class="v-form du-form" novalidate>
        <label class="du-q" for="du-ans">${esc(q.forMe)}</label>
        <input class="v-input" id="du-ans" maxlength="${LIMITS.answer}" autocomplete="off" placeholder="You" value="${esc(d.answers[i])}">
        <button class="du-whylink" type="button" data-k="why" ${showWhy ? 'hidden' : ''}>Add why (optional)</button>
        <div class="du-why" ${showWhy ? '' : 'hidden'}>
          <label class="sr-only" for="du-why">Why (optional)</label>
          <input class="v-input du-why-in" id="du-why" maxlength="${DUO_WHY_MAX}" autocomplete="off" placeholder="Because… (optional)" value="${esc(d.whys[i])}">
        </div>
        <label class="du-guessq" for="du-guess">What will ${name(p)} say?</label>
        <p class="du-theirq">${name(p)} sees: “${esc(q.forThem)}”</p>
        <input class="v-input" id="du-guess" maxlength="${LIMITS.answer}" autocomplete="off" placeholder="${esc(q.kind)}" value="${esc(d.guesses[i])}">
        <p class="v-error" role="alert">${esc(error)}</p>
        <div class="v-actions du-split">
          <button class="v-btn v-quiet" type="button" data-k="back">${i ? 'Back' : 'Later'}</button>
          <button class="v-btn v-primary" type="submit">${last ? 'Lock in' : 'Next'}</button>
        </div>
      </form>
    </section>`);
  const ans = f.main.querySelector<HTMLInputElement>('#du-ans')!;
  const why = f.main.querySelector<HTMLInputElement>('#du-why')!;
  const guess = f.main.querySelector<HTMLInputElement>('#du-guess')!;
  const keep = () => {
    d.answers[i] = ans.value;
    d.whys[i] = why.value;
    d.guesses[i] = guess.value;
    saveDraft(r, holder, d);
  };
  [ans, why, guess].forEach((el) => el.addEventListener('input', keep));
  if (!d.answers[i]) ans.focus({ preventScroll: true });
  f.main.querySelector('[data-k="why"]')!.addEventListener('click', (e) => {
    (e.currentTarget as HTMLElement).hidden = true;
    (f.main.querySelector('.du-why') as HTMLElement).hidden = false;
    why.focus();
  });
  f.main.querySelector('[data-k="back"]')!.addEventListener('click', () => (keep(), i ? playScreen(i - 1) : lobby()));
  f.main.querySelector('form')!.addEventListener('submit', async (e) => {
    e.preventDefault();
    keep();
    if (!d.answers[i].trim()) return void (f.main.querySelector('.v-error')!.textContent = 'Answer for yourself first. The guess can stay empty if you’ve no idea.');
    if (!last) return playScreen(i + 1);
    const missing = d.answers.findIndex((a) => !a.trim());
    if (missing >= 0) return playScreen(missing, 'This one still needs your answer.');
    const btn = f.main.querySelector<HTMLButtonElement>('[type="submit"]')!;
    btn.disabled = true;
    try {
      view = await api('play', { round: r.id, ...d });
      dropDraft(r, holder);
      await go(false);
    } catch (err) {
      btn.disabled = false;
      fail(err);
    }
  });
}

// ---------- waiting ----------

function waiting(what: 'play' | 'judging' | 'rule') {
  const r = view.round!;
  const o = other(holder);
  setScreen('waiting');
  scene.ambient(true);
  const line =
    what === 'play' ? `Waiting for ${name(o)}…` : what === 'judging' ? 'Reading your answers…' : `Waiting for ${name(o)} to rule on your guesses…`;
  f.render(`
    <section class="v-card">
      <p class="v-kicker">Round ${r.n}</p>
      <p class="v-wait"><span class="pulse"></span>${line}</p>
      ${what === 'rule' ? `<div class="v-actions v-stack"><button class="v-btn v-secondary" data-k="ai" ${r.canUseAi ? '' : 'hidden'}>Use the AI’s calls for ${name(o)}</button></div>` : ''}
      <p class="v-error" role="alert"></p>
      <div class="v-actions"><button class="v-btn v-quiet" data-k="lobby">Lobby</button></div>
    </section>`);
  f.main.querySelector('[data-k="lobby"]')!.addEventListener('click', () => lobby());
  f.main.querySelector('[data-k="ai"]')?.addEventListener('click', async () => {
    try {
      view = await api('use-ai', { round: r.id });
      go(false);
    } catch (e) {
      fail(e);
    }
  });
  if (gallery) return;
  stopPoll = poll(async () => {
    const v = await api('state', {}, holder);
    const nr = v.round;
    if (!nr || nr.id !== r.id || nr.phase !== r.phase || nr.played.join() !== r.played.join() || nr.ruled.join() !== r.ruled.join()) {
      view = v;
      return go(false);
    }
    if (nr.canUseAi) f.main.querySelector<HTMLElement>('[data-k="ai"]')?.removeAttribute('hidden');
  }, what === 'judging' ? 1500 : 2500);
}

// ---------- reveal and calls ----------

const rank = (t: TierKey) => ORDER.indexOf(t);

/** Which side's calls this phone makes: its own player, or both on one phone. */
const canCall = (r: RoundView, a: Who) => r.phase === 'rule' && !r.ruled[a] && (linked.shared || a === holder);

function presetCalls(r: RoundView) {
  for (const a of [0, 1] as Who[])
    if (calls[a].length !== DUO_Q) calls[a] = r.pairs!.filter((p) => p.answerer === a).map((p) => (p.guess ? (p.ai?.tier ?? null) : 'zut'));
}

function rowMarkup(r: RoundView, p: Pair) {
  const a = p.answerer;
  const g = other(a);
  const mine = canCall(r, a);
  const chosen = r.phase === 'done' || r.ruled[a] ? p.final : mine ? calls[a][p.i] : p.ai?.tier ?? null;
  const tier = (chosen ?? null) as TierKey | null;
  const overruled = p.ai && tier && r.ruled[a] && tier !== p.ai.tier;
  const struck = overruled && rank(p.ai!.tier) - rank(tier!) >= 2;
  const chips = !p.guess
    ? `<p class="du-skip">No guess. <span class="tier-zut du-tname">${TIERS.zut.name}</span></p>`
    : mine
      ? `<div class="du-chips" role="radiogroup" aria-label="How close was ${name(g)}’s guess? ${name(a)} decides.">${DUO_CALLS.map(
          (c) =>
            `<button type="button" role="radio" aria-checked="${tier === c.tier}" class="du-chip tier-${c.tier}${tier === c.tier ? ' on' : ''}" data-a="${a}" data-i="${p.i}" data-t="${c.tier}">${c.label}${p.ai?.tier === c.tier ? '<i class="du-ai" title="The AI’s pick">AI</i>' : ''}</button>`,
        ).join('')}</div>`
      : tier
        ? `<p class="du-verdict tier-${tier}">${struck ? `<s>${LABEL[p.ai!.tier as Call]}</s> ` : ''}<span class="du-tname">${TIERS[tier].name}</span> <span class="du-pts">+${TIERS[tier].points}</span>${overruled ? ` <span class="du-call">${name(a)}’s call</span>` : r.ruled[a] ? '' : ' <span class="du-call">AI’s first call</span>'}</p>`
        : `<p class="du-verdict">${name(a)} decides</p>`;
  return `
    <div class="du-row">
      <p class="du-said"><span>${name(a)} said</span> <b>${esc(p.answer)}</b>${p.why ? ` <i>because ${esc(p.why)}</i>` : ''}</p>
      <p class="du-said"><span>${name(g)} guessed</span> <b>${p.guess ? esc(p.guess) : '—'}</b></p>
      ${mine && linked.shared ? `<p class="du-decides">${name(a)} decides</p>` : ''}
      ${chips}
      ${p.ai?.note ? `<p class="du-note">${esc(p.ai.note)}</p>` : ''}
    </div>`;
}

function reveal(q: number): void {
  stopPolling();
  const r = view.round!;
  if (!r.pairs) return void go();
  presetCalls(r);
  setScreen('reveal');
  scene.ambient(false);
  const rows = r.pairs.filter((p) => p.i === q);
  const last = q === DUO_Q - 1;
  const calling = ([0, 1] as Who[]).some((a) => canCall(r, a));
  f.render(`
    <section class="v-card du-card du-reveal">
      <div class="du-top"><span class="v-kicker">Question ${q + 1} of ${DUO_Q}</span>${dots(q)}</div>
      ${q === 0 && r.aiResting ? '<p class="du-resting">The AI is resting tonight, so you two make every call.</p>' : ''}
      <p class="du-q du-q-small">${esc(r.questions[q].forMe)}</p>
      ${rows.map((p) => rowMarkup(r, p)).join('')}
      <p class="v-error" role="alert"></p>
      <div class="v-actions du-split">
        <button class="v-btn v-quiet" type="button" data-k="back">${q ? 'Back' : 'Lobby'}</button>
        <button class="v-btn v-primary" type="button" data-k="next">${!last ? 'Next' : calling ? 'Looks right' : r.phase === 'done' ? 'See the climb' : 'Done'}</button>
      </div>
    </section>`);
  f.main.querySelectorAll<HTMLButtonElement>('.du-chip').forEach((b) =>
    b.addEventListener('click', () => {
      const a = Number(b.dataset.a) as Who;
      const i = Number(b.dataset.i);
      calls[a][i] = b.dataset.t as TierKey;
      b.parentElement!.querySelectorAll('.du-chip').forEach((x) => {
        x.classList.toggle('on', x === b);
        x.setAttribute('aria-checked', String(x === b));
      });
    }),
  );
  f.main.querySelector('[data-k="back"]')!.addEventListener('click', () => (q ? reveal(q - 1) : lobby()));
  f.main.querySelector('[data-k="next"]')!.addEventListener('click', async (e) => {
    if (!last) return reveal(q + 1);
    if (!calling) return r.phase === 'done' ? summary() : go();
    const who = ([0, 1] as Who[]).filter((a) => canCall(r, a));
    for (const a of who) {
      const gap = calls[a].findIndex((t) => t === null);
      if (gap >= 0) return reveal(gap), void (f.main.querySelector('.v-error')!.textContent = `Tap how close this guess was${linked.shared ? `, ${view.names[a]}` : ''}.`);
    }
    const btn = e.currentTarget as HTMLButtonElement;
    btn.disabled = true;
    try {
      for (const a of who) view = await api('calls', { round: r.id, verdicts: calls[a] }, a);
      calls = [[], []];
      await go(false);
    } catch (err) {
      btn.disabled = false;
      fail(err);
    }
  });
}

// ---------- summary ----------

function summary() {
  stopPolling();
  const r = view.round!;
  const s = r.summary!;
  setScreen('summary');
  const tiers = r.pairs!.map((p) => p.final ?? 'zut');
  const [b0, b1] = s.by;
  const knew = Math.abs(b0 - b1) >= 60 ? (b0 > b1 ? `${name(0)} knew ${name(1)} better this round.` : `${name(1)} knew ${name(0)} better this round.`) : '';
  f.render(`
    <section class="v-card du-summary">
      <p class="v-kicker">Round ${r.n} · together</p>
      <p class="du-metres"><span class="du-count">0</span>&#8202;m</p>
      <p class="v-body">Up to ${landmarkFor(s.metres)}. ${esc(s.rating)}${knew ? ` ${knew}` : ''}</p>
      <ol class="pips du-sumpips" aria-label="${tiers.map((t) => TIERS[t].name).join(', ')}">${tiers.map((t) => `<li class="pip tier-${t}"></li>`).join('')}</ol>
      ${r.autoCalls.some(Boolean) ? `<p class="v-hint">The AI made ${r.autoCalls[0] && r.autoCalls[1] ? 'both sets of' : `${name(r.autoCalls[0] ? 0 : 1)}’s`} calls after the wait.</p>` : ''}
      <div class="v-actions v-stack">
        <button class="v-btn v-primary" data-k="new">New round</button>
        <button class="v-btn v-secondary" data-k="look">Look through the answers</button>
        <button class="v-btn v-secondary" data-k="copy">Copy result</button>
        <button class="v-btn v-quiet" data-k="lobby">Lobby</button>
      </div>
      <p class="v-hint" role="status"></p>
    </section>`);
  const pct = s.total / r.max;
  scene.ambient(false);
  scene.set({ sky: 0.3 + 0.6 * pct, height: 0, marker: true, animate: false, camera: 'tower' });
  setTimeout(() => scene.set({ height: s.metres, lights: 0.15 + 0.85 * pct, cascade: true }), 300);
  countUp(f.main.querySelector('.du-count')!, s.metres);
  f.main.querySelector('[data-k="new"]')!.addEventListener('click', async () => {
    try {
      holder = linked.who;
      view = await api('new');
      scene.set({ height: 0, camera: 'wide', marker: false });
      go(false);
    } catch (e) {
      fail(e);
    }
  });
  f.main.querySelector('[data-k="look"]')!.addEventListener('click', () => reveal(0));
  f.main.querySelector('[data-k="copy"]')!.addEventListener('click', async () => {
    const text = shareCard('Duo', new Date(s.date), tiers, s.metres);
    const hint = f.main.querySelectorAll('.v-hint')[f.main.querySelectorAll('.v-hint').length - 1]!;
    try {
      await navigator.clipboard.writeText(text);
      hint.textContent = 'Result copied. No answers or names in it.';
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

// ---------- sample mode (?gallery=) ----------

function sample(screen: string): View {
  const Q = [
    ['Which city would you teleport to for one evening?', 'A city'],
    ['What do you order when you can’t decide?', 'A dish'],
    ['What’s the first thing you do on a free Saturday?', 'A habit'],
    ['Apart from {p}, who knows you best?', 'A person'],
    ['Which trip of ours would you relive?', 'A trip'],
  ];
  const nm = ['Léa', 'Max'];
  const questions = Q.map(([q, kind], k) => ({ id: 'q' + k, kind, forMe: q.replace('{p}', nm[1]), forThem: q.replace('{p}', nm[0]) }));
  const said: [string, string, string, string, string][] = [
    ['Lisbon', 'Pad thai', 'Long run by the river', 'My sister', 'Our first Goa trip'],
    ['Kyoto', 'Biryani', 'Coffee in bed', 'My brother', 'The Lisbon one'],
  ];
  const guessed: [string, string, string, string, string][] = [
    ['Tokyo', 'Biryani', 'Coffee first thing', '', 'Lisbon'],
    ['Lisbon', 'Green curry', 'A run', 'Her sister', 'Goa'],
  ];
  const ai: Call[][] = [
    ['same', 'warm', 'warm', 'same', 'close'],
    ['warm', 'same', 'close', 'far', 'close'],
  ];
  const notes = [
    ['You went straight for Lisbon. Max’s pick, every time.', 'Same cuisine family, different plate.', 'You got the run, Léa added the river.', 'Her sister, without a doubt.', 'Goa it is, the first time.'],
    ['Right part of the world, wrong city.', 'Biryani, word for word.', 'Coffee, yes. In bed, you missed.', '', 'Lisbon, the one Max would relive.'],
  ];
  const done = screen === 'summary' || screen === 'reveal-done';
  const finalCalls: TierKey[][] = [
    ['same', 'close', 'warm', 'zut', 'close'],
    ['lukewarm', 'same', 'close', 'same', 'same'],
  ];
  const pairs: Pair[] = [];
  for (let i = 0; i < DUO_Q; i++)
    for (const a of [0, 1] as Who[]) {
      const g = other(a);
      const guess = guessed[g][i];
      pairs.push({
        i,
        answerer: a,
        answer: said[a][i],
        why: a === 0 && i === 0 ? 'where we had our first holiday' : '',
        guess,
        ai: screen.includes('resting') || !guess ? null : { tier: ai[a][i], note: notes[a][i], sure: true },
        call: done ? finalCalls[a][i] : null,
        final: done ? (guess ? finalCalls[a][i] : 'zut') : null,
      });
    }
  const phase: RoundView['phase'] = screen.startsWith('play') ? 'play' : screen === 'judging' ? 'judging' : done ? 'done' : 'rule';
  const total = done ? pairs.reduce((s, p) => s + TIERS[p.final!].points, 0) : 0;
  return {
    names: ['Léa', 'Max'],
    who: 0,
    best: 240,
    last: { n: 2, metres: 190 },
    round: {
      id: 'sample',
      n: 3,
      phase,
      questions,
      mine: null,
      played: [phase !== 'play' || screen === 'play-wait', phase !== 'play'],
      ruled: done ? [true, true] : screen === 'rule-wait' ? [true, false] : [false, false],
      autoCalls: [false, false],
      pairs: phase === 'rule' || done ? pairs : null,
      aiResting: screen.includes('resting'),
      canUseAi: screen === 'rule-wait',
      waitSeconds: 120,
      judgedAt: null,
      max: 1000,
      summary: done ? { total, metres: Math.round((330 * total) / 1000), by: [440, 475], rating: 'Très synchro.', date: Date.now() } : null,
    },
  };
}

function galleryScreen(g: string) {
  const r = view.round!;
  const q = Number(new URLSearchParams(location.search).get('q') ?? 0);
  if (g === 'lobby') return lobby();
  if (g === 'play' || g === 'play-why') {
    const d = loadDraft(r, 0);
    if (g === 'play-why') (d.answers[1] = 'Pad thai'), (d.whys[1] = 'the place by our first flat'), (d.guesses[1] = 'Biryani');
    saveDraft(r, 0, d);
    return playScreen(g === 'play-why' ? 1 : 0);
  }
  if (g === 'play-wait') return waiting('play');
  if (g === 'judging') return waiting('judging');
  if (g === 'rule-wait') return waiting('rule');
  if (g === 'cover') return cover(1);
  if (g === 'summary') return summary();
  if (g === 'reveal-done') return reveal(q);
  return reveal(q);
}

start();
