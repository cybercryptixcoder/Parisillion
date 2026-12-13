// Qui de nous? on the client (IDEATION.md §9). Ten cards, both tap a name,
// agree to score. No AI.

import { landmarkFor, shareCard, TIERS, type TierKey } from '../../shared/variants';
import { QUI_CARDS, quiAsk, REACTIONS, type Reaction } from '../../shared/qui';
import { ApiError, device, ensureCouple, esc, frame, poll, scene, vpost, type Frame, type Linked } from '../kit';
import './qui.css';

type Who = 0 | 1;
interface Card {
  id: string;
  text: string;
  picks?: [Who, Who];
  agree?: boolean;
  tier?: TierKey;
  reactions?: [Reaction | null, Reaction | null];
}
interface RoundView {
  id: string;
  n: number;
  daily: boolean;
  phase: 'tap' | 'reveal';
  cards: Card[];
  mine: Who[] | null;
  tapped: [boolean, boolean];
  theirs: Who[] | null;
  summary: null | { total: number; max: number; metres: number; rating: string; likely: [number, number]; split: number; date: number };
}
interface View {
  names: [string, string];
  who: Who;
  best: number;
  last: { n: number; metres: number } | null;
  round: RoundView | null;
}

const V = 'qui';
const other = (w: Who): Who => (w === 0 ? 1 : 0);
const gallery = new URLSearchParams(location.search).get('gallery');
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

let f: Frame;
let linked: Linked;
let view: View;
let holder: Who = 0;
let stopPoll: (() => void) | null = null;
let taps: (Who | null)[] = [];

const api = (action: string, extra: Record<string, unknown> = {}, who: Who = holder): Promise<View> =>
  gallery ? Promise.resolve(sampleAfter(action, extra, who)) : vpost<View>(V, action, { key: linked.key, who, ...extra });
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

const tapKey = (r: RoundView, w: Who) => `parisillion:qui:${r.id}:${w}`;
function loadTaps(r: RoundView, w: Who): (Who | null)[] {
  try {
    const d = JSON.parse(localStorage.getItem(tapKey(r, w)) ?? 'null');
    if (Array.isArray(d) && d.length === QUI_CARDS) return d;
  } catch {
    /* fresh */
  }
  return Array(QUI_CARDS).fill(null);
}
function saveTaps(r: RoundView, w: Who) {
  try {
    localStorage.setItem(tapKey(r, w), JSON.stringify(taps));
  } catch {
    /* memory only */
  }
}

function dots(i: number, n = QUI_CARDS, marks?: (boolean | null)[]) {
  return `<ol class="qd-dots" aria-hidden="true">${Array.from({ length: n }, (_, k) => `<li class="${marks?.[k] === true ? 'yes' : marks?.[k] === false ? 'no' : k < i ? 'done' : k === i ? 'now' : ''}"></li>`).join('')}</ol>`;
}

// ---------- start and lobby ----------

async function start() {
  f = frame({ variant: V, title: 'Qui de nous?' });
  scene.set({ sky: 0.55, lights: 0.5, height: 0, marker: false, camera: 'wide', animate: false });
  scene.ambient(true);
  if (gallery) {
    linked = { key: 'SAMPLE00', who: 0, names: ['Léa', 'Max'], shared: false };
    holder = 0;
    document.querySelector('.v-mode')!.textContent = 'Qui de nous? · sample';
    view = sample(gallery);
    return galleryScreen(gallery);
  }
  linked = await ensureCouple(f, {
    heading: 'Qui de nous?',
    body: 'Ten cards. You both tap a name at the same time, and you score when you point at the same person.',
    example: 'Who’s more likely to cry at a film?',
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
    f.render(`<section class="v-card"><h2 class="v-h2">Qui de nous?</h2><p class="v-error" role="alert"></p><div class="v-actions"><button class="v-btn v-primary" data-k="retry">Try again</button></div></section>`);
    fail(e);
    f.main.querySelector('[data-k="retry"]')!.addEventListener('click', () => lobby());
    return;
  }
  const r = view.round;
  const open = r?.phase === 'tap';
  f.render(`
    <section class="v-card qd-lobby">
      <p class="v-kicker">${name(0)} &amp; ${name(1)}</p>
      <h2 class="v-h2">Qui de nous?</h2>
      <p class="v-body">${open ? `Round ${r!.n} is under way.` : 'Ten cards. Who’s more likely to…? You both tap a name. Point at the same person to score.'}</p>
      ${view.last ? `<p class="qd-scores"><span>Last round <b>${view.last.metres}&#8202;m</b></span><span>Best <b>${view.best}&#8202;m</b></span></p>` : ''}
      <div class="v-actions v-stack">
        <button class="v-btn v-primary" data-k="go">${open ? 'Continue round ' + r!.n : 'New round'}</button>
        ${r?.phase === 'reveal' ? `<button class="v-btn v-secondary" data-k="again">See round ${r.n} again</button>` : ''}
      </div>
      <label class="qd-check"><input type="checkbox" data-k="shared" ${linked.shared ? 'checked' : ''}> We’re sharing one phone</label>
      <details class="qd-how">
        <summary>How to play</summary>
        <ul>
          <li>Ten cards, like “Who’s more likely to cry at a film?”</li>
          <li>You both tap a name without looking: yourself or your person.</li>
          <li>Point at the same person and you score. It’s about agreeing, not being right.</li>
          <li>A split is something to talk about, not a loss.</li>
          <li>Whoever gets picked can answer back: Guilty, Lies! or Fair.</li>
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
  f.main.querySelector('[data-k="again"]')?.addEventListener('click', () => reveal(0));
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
  if (r.phase === 'reveal') return reveal(0);
  if (!r.tapped[holder]) {
    taps = loadTaps(r, holder);
    const first = taps.findIndex((t) => t === null);
    return tapScreen(first < 0 ? QUI_CARDS - 1 : first);
  }
  if (linked.shared && !r.tapped[other(holder)]) return cover(other(holder));
  return waiting();
}

function cover(next: Who) {
  setScreen('cover');
  f.render(`
    <section class="v-card">
      <p class="v-kicker">One phone</p>
      <h2 class="v-h2">Hand it to ${name(next)}</h2>
      <p class="v-body">${name(other(next))}’s taps are in and hidden. ${name(next)}, your turn: same ten cards.</p>
      <div class="v-actions v-stack"><button class="v-btn v-primary" data-k="ready">I’m ${name(next)}</button></div>
    </section>`);
  f.main.querySelector('[data-k="ready"]')!.addEventListener('click', () => {
    holder = next;
    go();
  });
}

// ---------- tap ×10 ----------

function tapScreen(i: number) {
  const r = view.round!;
  const me = holder;
  const them = other(me);
  setScreen('tap');
  scene.ambient(false);
  const card = r.cards[i];
  f.render(`
    <section class="v-card qd-card">
      <div class="qd-top"><span class="v-kicker">${linked.shared ? `${name(me)} · ` : ''}Card ${i + 1} of ${QUI_CARDS}</span>${dots(i)}</div>
      <p class="qd-lead">Who’s more likely to</p>
      <h2 class="qd-prompt">${esc(card.text)}?</h2>
      <div class="qd-pick" role="group" aria-label="${esc(quiAsk(card.text))}">
        <button type="button" class="qd-name ${taps[i] === me ? 'on' : ''}" data-w="${me}" aria-pressed="${taps[i] === me}">${name(me)} <span>(me)</span></button>
        <button type="button" class="qd-name ${taps[i] === them ? 'on' : ''}" data-w="${them}" aria-pressed="${taps[i] === them}">${name(them)}</button>
      </div>
      <p class="v-error" role="alert"></p>
      <div class="v-actions qd-split">
        <button class="v-btn v-quiet" type="button" data-k="back">${i ? 'Back' : 'Lobby'}</button>
        ${taps[i] !== null && i < QUI_CARDS - 1 ? '<button class="v-btn v-quiet" type="button" data-k="fwd">Next</button>' : ''}
      </div>
    </section>`);
  const buttons = f.main.querySelectorAll<HTMLButtonElement>('.qd-name');
  buttons.forEach((b) =>
    b.addEventListener('click', () => {
      const w = Number(b.dataset.w) as Who;
      taps[i] = w;
      saveTaps(r, me);
      buttons.forEach((x) => {
        x.classList.toggle('on', x === b);
        x.setAttribute('aria-pressed', String(x === b));
        x.disabled = true;
      });
      setTimeout(() => (i < QUI_CARDS - 1 ? tapScreen(i + 1) : submit()), reduced ? 120 : 300);
    }),
  );
  f.main.querySelector('[data-k="back"]')!.addEventListener('click', () => (i ? tapScreen(i - 1) : lobby()));
  f.main.querySelector('[data-k="fwd"]')?.addEventListener('click', () => tapScreen(i + 1));
}

async function submit() {
  const r = view.round!;
  const gap = taps.findIndex((t) => t === null);
  if (gap >= 0) return tapScreen(gap);
  setScreen('sending');
  try {
    view = await api('picks', { round: r.id, picks: taps }, holder);
    try {
      localStorage.removeItem(tapKey(r, holder));
    } catch {
      /* fine */
    }
    await go(false);
  } catch (e) {
    tapScreen(QUI_CARDS - 1);
    fail(e);
  }
}

// ---------- waiting ----------

function waiting() {
  const r = view.round!;
  const o = other(holder);
  setScreen('waiting');
  scene.ambient(true);
  f.render(`
    <section class="v-card">
      <p class="v-kicker">Round ${r.n}</p>
      <p class="v-wait"><span class="pulse"></span>Your ten taps are in. Waiting for ${name(o)}…</p>
      <div class="v-actions"><button class="v-btn v-quiet" data-k="lobby">Lobby</button></div>
    </section>`);
  f.main.querySelector('[data-k="lobby"]')!.addEventListener('click', () => lobby());
  if (gallery) return;
  stopPoll = poll(async () => {
    const v = await api('state', {}, holder);
    if (!v.round || v.round.id !== r.id || v.round.phase !== r.phase) {
      view = v;
      return go(false);
    }
  }, 2000);
}

// ---------- reveal ×10 ----------

function reveal(i: number) {
  const r = view.round!;
  if (r.phase !== 'reveal') return void go();
  if (i >= QUI_CARDS) return summary();
  stopPolling();
  setScreen('reveal');
  scene.ambient(false);
  const c = r.cards[i];
  const [pa, pb] = c.picks!;
  const pickedWho = new Set<Who>([pa, pb]);
  // On a shared phone either of you can answer back; on two phones, only your own name.
  const mayReact = ([0, 1] as Who[]).filter((w) => pickedWho.has(w) && (linked.shared || w === linked.who));
  const marks = r.cards.map((x, k) => (k <= i ? !!x.agree : null));
  const reacts = ([0, 1] as Who[])
    .filter((w) => c.reactions![w])
    .map((w) => `<span class="qd-said">${name(w)}: ${esc(REACTIONS.find((x) => x.id === c.reactions![w])!.label)}</span>`)
    .join('');
  f.render(`
    <section class="v-card qd-card qd-reveal tier-${c.tier}">
      <div class="qd-top"><span class="v-kicker">Card ${i + 1} of ${QUI_CARDS}</span>${dots(i, QUI_CARDS, marks)}</div>
      <p class="qd-lead">Who’s more likely to</p>
      <h2 class="qd-prompt qd-prompt-small">${esc(c.text)}?</h2>
      <div class="qd-both">
        <div class="qd-said-by"><span class="qd-by">${name(0)} said</span><span class="qd-who ${pa === pb ? 'same' : ''}">${name(pa)}</span></div>
        <div class="qd-said-by"><span class="qd-by">${name(1)} said</span><span class="qd-who ${pa === pb ? 'same' : ''}">${name(pb)}</span></div>
      </div>
      <p class="qd-verdict">${c.agree ? `<span class="qd-heart" aria-hidden="true">♥</span> You agree: ${name(pa)}. <span class="qd-pts">+${TIERS[c.tier!].points}</span>` : `Split decision. <span class="qd-pts">+${TIERS[c.tier!].points}</span>`}</p>
      ${
        mayReact.length
          ? mayReact
              .map(
                (w) => `<div class="qd-react" role="group" aria-label="${name(w)} answers back">${linked.shared || pickedWho.size > 1 ? `<span class="qd-by">${name(w)}</span>` : ''}${REACTIONS.map(
                  (x) => `<button type="button" class="qd-chip ${c.reactions![w] === x.id ? 'on' : ''}" data-w="${w}" data-r="${x.id}" aria-pressed="${c.reactions![w] === x.id}">${esc(x.label)}</button>`,
                ).join('')}</div>`,
              )
              .join('')
          : ''
      }
      ${reacts && !mayReact.length ? `<p class="qd-reacts">${reacts}</p>` : ''}
      <p class="v-error" role="alert"></p>
      <div class="v-actions qd-split">
        <button class="v-btn v-quiet" type="button" data-k="back">${i ? 'Back' : 'Lobby'}</button>
        <button class="v-btn v-primary" type="button" data-k="next">${i === QUI_CARDS - 1 ? 'See the climb' : 'Next'}</button>
      </div>
    </section>`);
  if (c.agree && !reduced) scene.set({ lights: 0.55 + 0.04 * marks.filter(Boolean).length });
  f.main.querySelectorAll<HTMLButtonElement>('.qd-chip').forEach((b) =>
    b.addEventListener('click', async () => {
      const w = Number(b.dataset.w) as Who;
      const pick = (b.dataset.r as Reaction) === c.reactions![w] ? null : (b.dataset.r as Reaction);
      try {
        view = await api('react', { round: r.id, i, reaction: pick }, w);
        reveal(i);
      } catch (e) {
        fail(e);
      }
    }),
  );
  f.main.querySelector('[data-k="back"]')!.addEventListener('click', () => (i ? reveal(i - 1) : lobby()));
  f.main.querySelector('[data-k="next"]')!.addEventListener('click', () => reveal(i + 1));
  swipe(i);
  // Pick up the partner's reactions while you look at the cards.
  if (!gallery && !linked.shared)
    stopPoll = poll(async () => {
      const v = await api('state', {}, holder);
      if (v.round?.id === r.id && JSON.stringify(v.round.cards[i].reactions) !== JSON.stringify(c.reactions)) {
        view = v;
        reveal(i);
      }
    }, 4000);
}

function swipe(i: number) {
  const card = f.main.querySelector<HTMLElement>('.qd-reveal');
  if (!card) return;
  let x0: number | null = null;
  card.addEventListener('pointerdown', (e) => {
    if ((e.target as HTMLElement).closest('button')) return;
    x0 = e.clientX;
  });
  card.addEventListener('pointerup', (e) => {
    if (x0 === null) return;
    const dx = e.clientX - x0;
    x0 = null;
    if (dx < -50) reveal(i + 1);
    else if (dx > 50 && i) reveal(i - 1);
  });
}

// ---------- summary ----------

function summary() {
  stopPolling();
  const r = view.round!;
  const s = r.summary!;
  setScreen('summary');
  const tiers = r.cards.map((c) => c.tier!);
  f.render(`
    <section class="v-card qd-summary">
      <p class="v-kicker">Round ${r.n} · together</p>
      <p class="qd-metres"><span class="qd-count">0</span>&#8202;m</p>
      <p class="v-body">Up to ${landmarkFor(s.metres)}. ${esc(s.rating)}</p>
      <ol class="pips qd-sumpips" aria-label="${r.cards.filter((c) => c.agree).length} of ${QUI_CARDS} agreed">${tiers.map((t) => `<li class="pip tier-${t}"></li>`).join('')}</ol>
      <p class="qd-by">Who’s more likely, on cards you agreed</p>
      <dl class="qd-likely">
        <div><dt>${name(0)}</dt><dd>${s.likely[0]}</dd></div>
        <div><dt>${name(1)}</dt><dd>${s.likely[1]}</dd></div>
        <div><dt>Split</dt><dd>${s.split}</dd></div>
      </dl>
      <div class="v-actions v-stack">
        <button class="v-btn v-primary" data-k="new">New round</button>
        <button class="v-btn v-secondary" data-k="copy">Copy result</button>
        <button class="v-btn v-quiet" data-k="lobby">Lobby</button>
      </div>
      <p class="v-hint qd-copied" role="status"></p>
    </section>`);
  const pct = s.total / s.max;
  scene.set({ sky: 0.3 + 0.6 * pct, height: 0, marker: true, animate: false, camera: 'tower' });
  setTimeout(() => scene.set({ height: s.metres, lights: 0.15 + 0.85 * pct, cascade: true }), 300);
  countUp(f.main.querySelector('.qd-count')!, s.metres);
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
  f.main.querySelector('[data-k="copy"]')!.addEventListener('click', async () => {
    const text = shareCard('Qui de nous?', new Date(s.date), tiers, s.metres);
    const hint = f.main.querySelector('.qd-copied')!;
    try {
      await navigator.clipboard.writeText(text);
      hint.textContent = 'Result copied. No names or cards in it.';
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
  if (reduced) return void (el.textContent = String(to));
  const t0 = performance.now();
  const tick = (t: number) => {
    const k = Math.max(0, Math.min(1, (t - t0) / 2200));
    el.textContent = String(Math.round(to * (1 - Math.pow(1 - k, 3))));
    if (k < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

// ---------- sample mode (?gallery=) ----------

const SAMPLE = ['cry at a film', 'get lost with the map open', 'eat the last slice', 'start singing in the car', 'forget an anniversary', 'adopt a stray cat', 'fall asleep during a movie', 'plan a surprise trip', 'win an argument about directions', 'say sorry first'];
const PA: Who[] = [0, 1, 1, 0, 1, 0, 0, 1, 0, 1];
const PB: Who[] = [0, 1, 0, 0, 1, 0, 1, 1, 0, 1];

function sample(screen: string): View {
  const reveal = screen.startsWith('reveal') || screen === 'summary';
  const cards: Card[] = SAMPLE.map((text, i) =>
    reveal ? { id: 'q' + i, text, picks: [PA[i], PB[i]], agree: PA[i] === PB[i], tier: PA[i] === PB[i] ? 'same' : 'far', reactions: [i === 0 ? 'guilty' : null, i === 2 ? 'lies' : null] } : { id: 'q' + i, text },
  );
  const agreed = cards.filter((c) => c.agree).length;
  const total = agreed * 100 + (10 - agreed) * 10;
  const likely: [number, number] = [0, 0];
  PA.forEach((p, i) => p === PB[i] && likely[p]++);
  return {
    names: ['Léa', 'Max'],
    who: 0,
    best: 280,
    last: { n: 4, metres: 251 },
    round: {
      id: 'sample',
      n: 5,
      daily: true,
      phase: reveal ? 'reveal' : 'tap',
      cards,
      mine: reveal ? PA : screen === 'waiting' ? PA : null,
      tapped: [reveal || screen === 'waiting', reveal],
      theirs: reveal ? PB : null,
      summary: reveal ? { total, max: 1000, metres: Math.round((330 * total) / 1000), rating: 'Très synchro.', likely, split: 10 - agreed, date: Date.now() } : null,
    },
  };
}

function sampleAfter(action: string, extra: Record<string, unknown>, who: Who): View {
  if (action === 'react') {
    const c = view.round!.cards[extra.i as number];
    c.reactions![who] = extra.reaction as Reaction | null;
  }
  if (action === 'picks') view.round!.tapped[who] = true;
  return view ?? sample(gallery!);
}

function galleryScreen(g: string) {
  const k = Number(new URLSearchParams(location.search).get('k') ?? 0);
  if (g === 'lobby') return lobby();
  if (g === 'tap' || g === 'tap-picked') {
    taps = Array(QUI_CARDS).fill(null);
    if (g === 'tap-picked') taps[0] = 0;
    return tapScreen(0);
  }
  if (g === 'waiting') return waiting();
  if (g === 'cover') return cover(1);
  if (g === 'summary') return summary();
  return reveal(k);
}

start();
