// Fréquence on the client (IDEATION.md §5): lobby, three clue screens, three
// needle screens, a six-card reveal and the climb. Works on two phones (both act
// at once) or one shared phone (two hand-overs, secrets hidden behind a cover).

import { FQ_CLUE_MAX, fqClueProblem } from '../../shared/frequence';
import { landmarkFor, shareCard, TIERS, type TierKey } from '../../shared/variants';
import { ApiError, device, ensureCouple, esc, frame, poll, scene, vpost, type Frame, type Linked } from '../kit';
import { bindDial, dialMarkup, setNeedle, showZone } from './dial';
import { FREQUENCE_CARDS } from '../../shared/content/frequence-cards';
import { fqTier } from '../../shared/frequence';
import { metresFor, ratingLine } from '../../shared/variants';
import './frequence.css';

type Who = 0 | 1;
interface Card {
  id: string;
  left: string;
  right: string;
}
interface Item {
  giver: Who;
  card: Card;
  clue: string;
  target: number;
  guess: number;
  tier: TierKey;
}
interface RoundView {
  id: string;
  n: number;
  phase: 'clues' | 'guesses' | 'reveal';
  daily: boolean;
  mine: { offers: [Card, Card][]; targets: number[]; picks: (0 | 1)[] | null; clues: string[] | null };
  partner: { cluesIn: boolean; guessesIn: boolean };
  toGuess: { cards: Card[]; clues: string[] } | null;
  myGuesses: number[] | null;
  reveal: null | { items: Item[]; total: number; max: number; metres: number; rating: string; date: number };
}
interface View {
  names: [string, string];
  who: Who;
  best: number;
  last: { n: number; metres: number } | null;
  dailyPlayed: boolean;
  round: RoundView | null;
}

const V = 'frequence';
const other = (w: Who): Who => (w === 0 ? 1 : 0);

let f: Frame;
let linked: Linked;
let holder: Who = 0;
let view: View;
let stopPoll: (() => void) | null = null;
let clueDraft: string[] = [];
let pickDraft: (0 | 1 | null)[] = [null, null, null];
/** Clues the AI questioned, by card: sending the same text again overrides it. */
let questioned: (string | null)[] = [null, null, null];
let needles: (number | null)[] = [];

/** ?gallery=<screen> shows a screen with sample data and no server, for design checks. */
const gallery = new URLSearchParams(location.search).get('gallery');

const api = (action: string, extra: Record<string, unknown> = {}, who: Who = holder): Promise<View> =>
  gallery ? Promise.resolve(sample(gallery)) : vpost<View>(V, action, { key: linked.key, who, ...extra });
const name = (w: Who) => esc(view?.names[w] ?? linked.names[w]);

function setScreen(s: string) {
  document.body.dataset.screen = s;
  document.body.dataset.v = V;
}

function stopPolling() {
  stopPoll?.();
  stopPoll = null;
}

function fail(e: unknown, where: Element | null = f.main.querySelector('.v-error')) {
  const msg = e instanceof Error ? e.message : 'Something went wrong. Try again.';
  if (where) where.textContent = msg;
  else f.announce(msg);
  if (e instanceof ApiError && e.extra?.stale) setTimeout(() => play(), 900);
}

// ---------- start ----------

async function start() {
  f = frame({ variant: V, title: 'Fréquence' });
  scene.set({ sky: 0.5, lights: 0.5, height: 0, marker: false, camera: 'wide', animate: false });
  scene.ambient(true);
  if (gallery) return showGallery(gallery);
  linked = await ensureCouple(f, {
    heading: 'Fréquence',
    body: 'Give a clue from your life together. Your person sets the dial. The closer the needle, the higher you both climb.',
    example: 'Normal to Weird: you say “our first flat”, and your person swings the needle to where they think the target is.',
  });
  holder = linked.who;
  await lobby();
}

async function lobby(note = '') {
  stopPolling();
  setScreen('lobby');
  scene.ambient(true);
  try {
    view = await api('state', {}, linked.who);
  } catch (e) {
    f.render(`<section class="v-card"><h2 class="v-h2">Fréquence</h2><p class="v-error" role="alert"></p>
      <div class="v-actions"><button class="v-btn v-primary" data-k="retry">Try again</button></div></section>`);
    fail(e);
    f.main.querySelector('[data-k="retry"]')!.addEventListener('click', () => lobby());
    return;
  }
  const r = view.round;
  const open = r && r.phase !== 'reveal';
  const status = open
    ? `Round ${r!.n} is under way.`
    : view.dailyPlayed
      ? 'Free play: fresh cards each round.'
      : 'Today’s cards are ready. Every couple gets the same six scales today.';
  f.render(`
    <section class="v-card fq-lobby">
      <p class="v-kicker">${name(0)} &amp; ${name(1)}</p>
      <h2 class="v-h2">Fréquence</h2>
      <p class="v-body">${esc(status)}</p>
      ${view.last ? `<p class="fq-scores"><span>Last round <b>${view.last.metres}&#8202;m</b></span><span>Best <b>${view.best}&#8202;m</b></span></p>` : ''}
      ${note ? `<p class="v-hint" role="status">${esc(note)}</p>` : ''}
      <div class="v-actions v-stack">
        <button class="v-btn v-primary" data-k="go">${open ? 'Continue round ' + r!.n : 'New round'}</button>
        ${r && !open ? `<button class="v-btn v-secondary" data-k="again">See round ${r.n} again</button>` : ''}
      </div>
      <label class="fq-shared"><input type="checkbox" ${linked.shared ? 'checked' : ''} data-k="shared"> We’re sharing one phone</label>
      <details class="fq-how">
        <summary>How to play</summary>
        <ul>
          <li>Each of you gets three scales, like Normal to Weird, with a secret target on each. Pick one of two scales for each.</li>
          <li>Write a clue that sits right on your target: a thing, place, person or moment from your life together.</li>
          <li>Your person sees your clue, not the target, and sets the needle.</li>
          <li>The closer the needle, the more you both score. It’s one shared total.</li>
          <li>Six cards, then you climb the tower together.</li>
        </ul>
      </details>
    </section>`);
  f.main.querySelector('[data-k="go"]')!.addEventListener('click', async (e) => {
    const b = e.currentTarget as HTMLButtonElement;
    b.disabled = true;
    try {
      if (!open) view = await api('new', {}, linked.who);
      clueDraft = [];
      needles = [];
      await play();
    } catch (err) {
      b.disabled = false;
      f.announce(err instanceof Error ? err.message : 'Try again.');
    }
  });
  f.main.querySelector('[data-k="again"]')?.addEventListener('click', () => reveal(0));
  f.main.querySelector<HTMLInputElement>('[data-k="shared"]')!.addEventListener('change', (e) => {
    const shared = (e.target as HTMLInputElement).checked;
    linked = { ...linked, shared };
    device.update(linked.key, { shared });
  });
}

// ---------- who acts next ----------

/** Fetches the round and moves to whoever should act now on this phone. */
async function play() {
  stopPolling();
  view = await api('state', {}, holder);
  const r = view.round;
  if (!r) return lobby();
  if (r.phase === 'reveal') return reveal(0);
  const doneMine = r.phase === 'clues' ? !!r.mine.clues : !!r.myGuesses;
  const doneTheirs = r.phase === 'clues' ? r.partner.cluesIn : r.partner.guessesIn;
  if (!doneMine) return act(r);
  if (linked.shared && !doneTheirs) return cover(other(holder));
  return waiting(r);
}

function act(r: RoundView) {
  if (r.phase === 'clues') {
    if (clueDraft.length !== 3) clueDraft = ['', '', ''];
    if (pickDraft.length !== 3) pickDraft = [null, null, null];
    return pickDraft[0] == null ? pickScreen(0) : clueScreen(0);
  }
  if (needles.length !== 3) needles = [null, null, null];
  return guessScreen(0);
}

function cover(next: Who) {
  setScreen('cover');
  f.render(`
    <section class="v-card fq-cover">
      <p class="v-kicker">One phone</p>
      <h2 class="v-h2">Hand it to ${name(next)}</h2>
      <p class="v-body">${name(other(next))}, no peeking: the next screen is ${name(next)}’s secret.</p>
      <div class="v-actions v-stack"><button class="v-btn v-primary" data-k="ready">I’m ${name(next)}</button></div>
    </section>`);
  f.main.querySelector('[data-k="ready"]')!.addEventListener('click', async () => {
    holder = next;
    clueDraft = [];
    pickDraft = [null, null, null];
    needles = [];
    await play();
  });
}

function waiting(r: RoundView) {
  setScreen('waiting');
  scene.ambient(true);
  const o = other(holder);
  const what = r.phase === 'clues' ? 'clues' : 'needles';
  f.render(`
    <section class="v-card">
      <p class="v-kicker">Round ${r.n}</p>
      <h2 class="v-h2">Your ${what} are in</h2>
      <p class="v-wait">Waiting for ${name(o)}’s ${what}…</p>
      <div class="v-actions"><button class="v-btn v-quiet" data-k="lobby">Back to the lobby</button></div>
    </section>`);
  f.main.querySelector('[data-k="lobby"]')!.addEventListener('click', () => lobby());
  stopPoll = poll(async () => {
    const v = await api('state', {}, holder);
    const nr = v.round;
    if (!nr || nr.id !== r.id || nr.phase !== r.phase) {
      stopPolling();
      f.announce(`${view.names[o]} is done.`);
      await play();
    }
  }, 2500);
}

// ---------- clues ----------

function pickScreen(i: number) {
  const r = view.round!;
  setScreen('pick');
  scene.ambient(false);
  const pair = r.mine.offers[i];
  f.render(`
    <section class="v-card fq-card">
      <div class="fq-top"><span class="v-kicker">Your card ${i + 1} of 3</span>${dots(i)}</div>
      <h2 class="v-h2">Pick a scale</h2>
      <p class="v-body">Choose the one you can think of a clue for. Your target is the same on either.</p>
      <div class="fq-choices">
        ${pair.map((c, k) => `<button class="fq-choice" data-pick="${k}" aria-pressed="${pickDraft[i] === k}"><span>${esc(c.left)}</span><i aria-hidden="true"></i><span>${esc(c.right)}</span></button>`).join('')}
      </div>
      <div class="v-actions">
        ${i > 0 ? '<button class="v-btn v-quiet" type="button" data-k="back">Back</button>' : '<button class="v-btn v-quiet" type="button" data-k="lobby">Later</button>'}
      </div>
    </section>`);
  f.main.querySelectorAll<HTMLButtonElement>('[data-pick]').forEach((b) =>
    b.addEventListener('click', () => {
      pickDraft[i] = Number(b.dataset.pick) as 0 | 1;
      clueScreen(i);
    }),
  );
  f.main.querySelector('[data-k="back"]')?.addEventListener('click', () => clueScreen(i - 1));
  f.main.querySelector('[data-k="lobby"]')?.addEventListener('click', () => lobby());
}

function clueScreen(i: number, error = '') {
  const r = view.round!;
  if (pickDraft[i] == null) return pickScreen(i);
  setScreen('clue');
  scene.ambient(false);
  const card = r.mine.offers[i][pickDraft[i]!];
  const last = i === 2;
  f.render(`
    <section class="v-card fq-card">
      <div class="fq-top"><span class="v-kicker">Your card ${i + 1} of 3</span>${dots(i)}</div>
      ${dialMarkup({ left: esc(card.left), right: esc(card.right), target: r.mine.targets[i] })}
      <form class="v-form fq-form" novalidate>
        <label class="v-label" for="fq-clue">Your clue for ${name(other(holder))}</label>
        <input class="v-input" id="fq-clue" maxlength="${FQ_CLUE_MAX}" autocomplete="off" enterkeyhint="${last ? 'send' : 'next'}" value="${esc(clueDraft[i] ?? '')}" placeholder="Something that sits right on the gold">
        <p class="fq-hint">Name one real thing you both know: a place, a dish, a person, a night.</p>
        <p class="fq-hint">Check which end it leans to, and say whose view it is if it matters (“my karaoke video”).</p>
        <p class="v-error" role="alert">${esc(error)}</p>
        <div class="v-actions fq-split">
          <button class="v-btn v-quiet" type="button" data-k="back">Other scale</button>
          <button class="v-btn v-primary" type="submit">${last ? 'Send my clues' : 'Next'}</button>
        </div>
      </form>
    </section>`, !error);
  const input = f.main.querySelector<HTMLInputElement>('#fq-clue')!;
  if (error) input.focus();
  input.addEventListener('input', () => (clueDraft[i] = input.value));
  f.main.querySelector('[data-k="back"]')!.addEventListener('click', () => pickScreen(i));
  f.main.querySelector('form')!.addEventListener('submit', async (e) => {
    e.preventDefault();
    clueDraft[i] = input.value.trim();
    const p = fqClueProblem(clueDraft[i]);
    if (p) return clueScreen(i, p);
    if (!last) return pickDraft[i + 1] == null ? pickScreen(i + 1) : clueScreen(i + 1);
    const btn = f.main.querySelector<HTMLButtonElement>('button[type="submit"]')!;
    btn.disabled = true;
    btn.textContent = 'Checking…';
    try {
      const insist = clueDraft.map((c, k) => (questioned[k] === c ? k : -1)).filter((k) => k >= 0);
      view = await api('clues', { round: r.id, picks: pickDraft, clues: clueDraft, insist });
      clueDraft = [];
      pickDraft = [null, null, null];
      questioned = [null, null, null];
      await play();
    } catch (err) {
      if (err instanceof ApiError && Array.isArray(err.extra?.bad) && err.extra.bad.length) {
        if (err.extra.ai) for (const k of err.extra.bad as number[]) questioned[k] = clueDraft[k];
        return clueScreen(err.extra.bad[0], err.message);
      }
      btn.disabled = false;
      btn.textContent = 'Send my clues';
      fail(err);
    }
  });
}

function dots(i: number, n = 3) {
  return `<ol class="fq-dots" aria-hidden="true">${Array.from({ length: n }, (_, k) => `<li class="${k < i ? 'done' : k === i ? 'now' : ''}"></li>`).join('')}</ol>`;
}

// ---------- needles ----------

function guessScreen(i: number) {
  const r = view.round!;
  const tg = r.toGuess!;
  setScreen('guess');
  scene.ambient(false);
  const card = tg.cards[i];
  const o = other(holder);
  const last = i === 2;
  f.render(`
    <section class="v-card fq-card">
      <div class="fq-top"><span class="v-kicker">${name(o)}’s card ${i + 1} of 3</span>${dots(i)}</div>
      <p class="fq-says">${name(o)} says</p>
      <p class="fq-clue">“${esc(tg.clues[i])}”</p>
      ${dialMarkup({ left: esc(card.left), right: esc(card.right), needle: needles[i], interactive: true, label: `Where ${esc(view.names[o])}’s clue sits` })}
      <p class="fq-hint fq-drag">${needles[i] == null ? 'Tap the dial where you think it sits, then drag.' : 'Drag the needle, or use the arrow keys.'}</p>
      <div class="v-actions fq-split">
        ${i > 0 ? '<button class="v-btn v-quiet" type="button" data-k="back">Back</button>' : '<button class="v-btn v-quiet" type="button" data-k="lobby">Later</button>'}
        <button class="v-btn v-primary" type="button" data-k="lock"${needles[i] == null ? ' disabled' : ''}>${last ? 'Lock in all three' : 'Lock it in'}</button>
      </div>
      <p class="v-error" role="alert"></p>
    </section>`);
  const dial = f.main.querySelector('.fq-dial')!;
  const lock = f.main.querySelector<HTMLButtonElement>('[data-k="lock"]')!;
  bindDial(dial, needles[i] ?? null, card.left, card.right, (v) => {
    needles[i] = v;
    lock.disabled = false;
    f.main.querySelector('.fq-drag')!.textContent = 'Drag the needle, or use the arrow keys.';
  });
  f.main.querySelector('[data-k="back"]')?.addEventListener('click', () => guessScreen(i - 1));
  f.main.querySelector('[data-k="lobby"]')?.addEventListener('click', () => lobby());
  f.main.querySelector('[data-k="lock"]')!.addEventListener('click', async (e) => {
    if (!last) return guessScreen(i + 1);
    const btn = e.currentTarget as HTMLButtonElement;
    btn.disabled = true;
    try {
      view = await api('guesses', { round: r.id, guesses: needles });
      needles = [];
      await play();
    } catch (err) {
      btn.disabled = false;
      fail(err);
    }
  });
}

// ---------- reveal ----------

function reveal(k: number) {
  stopPolling();
  const r = view.round!;
  const rv = r.reveal!;
  if (k >= rv.items.length) return summary();
  setScreen('reveal');
  const it = rv.items[k];
  const g = other(it.giver);
  const tier = TIERS[it.tier];
  const running = rv.items.slice(0, k + 1).reduce((a, x) => a + TIERS[x.tier].points, 0);
  f.render(`
    <section class="v-card fq-card fq-reveal">
      <div class="fq-top"><span class="v-kicker">Card ${k + 1} of 6</span>${dots(k, 6)}</div>
      <p class="fq-says">${name(it.giver)} said</p>
      <p class="fq-clue">“${esc(it.clue)}”</p>
      ${dialMarkup({ left: esc(it.card.left), right: esc(it.card.right), needle: 50 })}
      <div class="fq-verdict tier-${it.tier}" aria-live="polite">
        <p class="fq-tier">${tier.name}</p>
        <p class="fq-pts">+${tier.points}</p>
      </div>
      <p class="fq-line">${it.tier === 'same' ? `${name(g)} read ${name(it.giver)}’s mind.` : ''}</p>
      <div class="v-actions fq-split">
        <span class="fq-running">${running} of ${rv.max}</span>
        <button class="v-btn v-primary" data-k="next">${k === rv.items.length - 1 ? 'See how high we climbed' : 'Next card'}</button>
      </div>
    </section>`);
  const dial = f.main.querySelector('.fq-dial')!;
  const card = f.main.querySelector('.fq-reveal')!;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  setNeedle(dial, 50, true);
  setTimeout(() => setNeedle(dial, it.guess), reduce ? 0 : 250);
  setTimeout(() => showZone(dial, it.target), reduce ? 0 : 1500);
  setTimeout(() => card.classList.add('is-scored'), reduce ? 0 : 2000);
  f.main.querySelector('[data-k="next"]')!.addEventListener('click', () => reveal(k + 1));
}

function summary() {
  const r = view.round!;
  const rv = r.reveal!;
  setScreen('summary');
  const m = rv.metres;
  const pct = rv.total / rv.max;
  const tiers = rv.items.map((x) => x.tier);
  f.render(`
    <section class="v-card fq-summary">
      <p class="v-kicker">Round ${r.n} · together</p>
      <p class="fq-metres"><span class="fq-count">0</span>&#8202;m</p>
      <p class="v-body">${landmarkFor(m)}. ${esc(rv.rating)}</p>
      <ol class="pips fq-pips" aria-label="${tiers.map((t) => TIERS[t].name).join(', ')}">${tiers.map((t) => `<li class="pip tier-${t}"></li>`).join('')}</ol>
      <div class="v-actions v-stack">
        <button class="v-btn v-primary" data-k="new">New round</button>
        <button class="v-btn v-secondary" data-k="copy">Copy result</button>
        <button class="v-btn v-quiet" data-k="lobby">Lobby</button>
      </div>
      <p class="v-hint" role="status"></p>
    </section>`);
  scene.ambient(false);
  scene.set({ sky: 0.3 + 0.6 * pct, height: 0, marker: true, animate: false, camera: 'tower' });
  setTimeout(() => scene.set({ height: m, lights: 0.15 + 0.85 * pct, cascade: true }), 300);
  countUp(f.main.querySelector('.fq-count')!, m);
  f.main.querySelector('[data-k="new"]')!.addEventListener('click', async () => {
    try {
      holder = linked.who;
      view = await api('new', {}, linked.who);
      scene.set({ height: 0, camera: 'wide', marker: false });
      await play();
    } catch (e) {
      fail(e, f.main.querySelector('.v-hint'));
    }
  });
  f.main.querySelector('[data-k="copy"]')!.addEventListener('click', async () => {
    const text = shareCard('Fréquence', new Date(rv.date), tiers, m);
    const hint = f.main.querySelector('.v-hint')!;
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
  const dur = 2200;
  const tick = (t: number) => {
    const p = Math.max(0, Math.min(1, (t - t0) / dur));
    el.textContent = String(Math.round(to * (1 - Math.pow(1 - p, 3))));
    if (p < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

// ---------- sample data (?gallery=) ----------

function sample(screen: string): View {
  const cards = FREQUENCE_CARDS.slice(0, 6).map((c) => ({ id: c.id, left: c.left, right: c.right }));
  const mine = cards.slice(0, 3);
  const theirs = cards.slice(3, 6);
  const clues = ['Our first flat', 'Your mum’s lasagne', 'The Lisbon trip'];
  const targets = [72, 31, 88];
  const guesses = [70, 45, 60];
  const items: Item[] = [];
  for (let i = 0; i < 3; i++)
    for (const giver of [0, 1] as Who[]) {
      const target = giver === 0 ? targets[i] : [18, 64, 50][i];
      const guess = giver === 0 ? guesses[i] : [21, 40, 50][i];
      items.push({ giver, card: giver === 0 ? mine[i] : theirs[i], clue: giver === 0 ? clues[i] : ['Sunday mornings', 'Karaoke night', 'The red sofa'][i], target, guess, tier: fqTier(Math.abs(guess - target)) });
    }
  const total = items.reduce((a, x) => a + TIERS[x.tier].points, 0);
  const phase = screen === 'guess' || screen === 'guess-placed' || screen === 'waiting-guess' ? 'guesses' : screen === 'reveal' || screen === 'summary' ? 'reveal' : 'clues';
  return {
    names: ['Léa', 'Max'],
    who: 0,
    best: 240,
    last: { n: 3, metres: 190 },
    dailyPlayed: screen !== 'lobby-empty',
    round:
      screen === 'lobby-empty'
        ? null
        : {
            id: 'sample',
            n: 4,
            phase,
            daily: false,
            mine: { offers: mine.map((c, i) => [c, FREQUENCE_CARDS[20 + i]] as [Card, Card]), targets, picks: screen === 'waiting' ? [0, 0, 0] : null, clues: screen === 'waiting' ? clues : null },
            partner: { cluesIn: phase !== 'clues', guessesIn: phase === 'reveal' },
            toGuess: phase === 'clues' ? null : { cards: theirs, clues: ['Sunday mornings', 'Karaoke night', 'The red sofa'] },
            myGuesses: screen === 'waiting-guess' ? guesses : null,
            reveal: phase === 'reveal' ? { items, total, max: 600, metres: metresFor(total, 600), rating: ratingLine(total, 600), date: Date.now() } : null,
          },
  };
}

function showGallery(screen: string) {
  linked = { key: 'SAMPLE00', who: 0, names: ['Léa', 'Max'], shared: false };
  holder = 0;
  view = sample(screen);
  document.querySelector('.v-mode')!.textContent = 'Fréquence · sample';
  const r = view.round;
  if (screen === 'lobby' || screen === 'lobby-empty') return lobby();
  if (screen === 'pick') return (clueDraft = ['', '', '']), (pickDraft = [null, null, null]), pickScreen(0);
  if (screen === 'clue') return (clueDraft = ['Our first flat', '', '']), (pickDraft = [0, null, null]), clueScreen(0);
  if (screen === 'clue-error') return (clueDraft = ['pretty far right', '', '']), (pickDraft = [0, null, null]), clueScreen(0, 'Give a thing, not a position. Try a place, a person or a moment.');
  if (screen === 'guess') return (needles = [null, null, null]), guessScreen(0);
  if (screen === 'guess-placed') return (needles = [62, 50, 50]), guessScreen(0);
  if (screen === 'cover') return cover(1);
  if (screen === 'waiting' || screen === 'waiting-guess') return waiting(r!);
  if (screen === 'reveal') return reveal(Number(new URLSearchParams(location.search).get('card') ?? 0));
  if (screen === 'summary') return summary();
  return lobby();
}

start();
