// Le Vrai on the client (IDEATION.md §8). Both answer about themselves (with an
// optional bluff), the AI writes fakes in each person's style, and each spots
// their person's real answer among four.

import { LIMITS } from '../../shared/game';
import { landmarkFor, shareCard, TIERS, type TierKey } from '../../shared/variants';
import { VR_BLUFF_MAX, VR_Q } from '../../shared/vrai';
import { switchTo } from '../registry';
import { ApiError, device, ensureCouple, esc, frame, poll, scene, vpost, type Frame, type Linked } from '../kit';
import './vrai.css';

type Who = 0 | 1;
interface Spot {
  skipped: boolean;
  opts: string[];
  picks: number[];
  tries: number;
  real: number | null;
  bluff: number | null;
  tier: TierKey | null;
}
interface Side {
  opts: string[];
  real: number;
  bluff: number;
  skipped: boolean;
  answer: string;
  picks: number[];
  alsoTrue: number[];
  tier: TierKey | null;
}
interface RoundView {
  id: string;
  n: number;
  phase: 'answer' | 'writing' | 'spot' | 'reveal' | 'noai';
  questions: { id: string; kind: string; forMe: string; forThem: string }[];
  mine: { answers: string[]; bluffs: string[] } | null;
  answered: [boolean, boolean];
  spotted: [boolean, boolean];
  aiFailed: [boolean, boolean];
  spot: Spot[] | null;
  sides: [Side[], Side[]] | null;
  summary: null | { total: number; max: number; metres: number; rating: string; date: number };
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
  bluffs: string[];
}

const V = 'vrai';
const other = (w: Who): Who => (w === 0 ? 1 : 0);
const gallery = new URLSearchParams(location.search).get('gallery');

let f: Frame;
let linked: Linked;
let view: View;
let holder: Who = 0;
let stopPoll: (() => void) | null = null;

const api = (action: string, extra: Record<string, unknown> = {}, who: Who = holder): Promise<View> =>
  gallery ? Promise.resolve(sampleAfter(action, extra)) : vpost<View>(V, action, { key: linked.key, who, ...extra });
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

const draftKey = (r: RoundView, w: Who) => `parisillion:vrai:${r.id}:${w}`;
function loadDraft(r: RoundView, w: Who): Draft {
  try {
    const d = JSON.parse(localStorage.getItem(draftKey(r, w)) ?? 'null');
    if (d && Array.isArray(d.answers)) return d;
  } catch {
    /* fresh */
  }
  return { answers: Array(VR_Q).fill(''), bluffs: Array(VR_Q).fill('') };
}
function saveDraft(r: RoundView, w: Who, d: Draft) {
  try {
    localStorage.setItem(draftKey(r, w), JSON.stringify(d));
  } catch {
    /* memory only */
  }
}

function dots(i: number, n = VR_Q) {
  return `<ol class="vr-dots" aria-hidden="true">${Array.from({ length: n }, (_, k) => `<li class="${k < i ? 'done' : k === i ? 'now' : ''}"></li>`).join('')}</ol>`;
}

// ---------- start and lobby ----------

async function start() {
  f = frame({ variant: V, title: 'Le Vrai' });
  scene.set({ sky: 0.5, lights: 0.5, height: 0, marker: false, camera: 'wide', animate: false });
  scene.ambient(true);
  if (gallery) {
    linked = { key: 'SAMPLE00', who: 0, names: ['Léa', 'Max'], shared: false };
    holder = 0;
    document.querySelector('.v-mode')!.textContent = 'Le Vrai · sample';
    view = sample(gallery);
    return galleryScreen(gallery);
  }
  linked = await ensureCouple(f, {
    heading: 'Le Vrai',
    body: 'The AI writes fakes of your answers. Can your person spot the real one?',
    example: 'Kyoto, Lisbon, Oslo or Rome: only one is really your person’s answer.',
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
    f.render(`<section class="v-card"><h2 class="v-h2">Le Vrai</h2><p class="v-error" role="alert"></p><div class="v-actions"><button class="v-btn v-primary" data-k="retry">Try again</button></div></section>`);
    fail(e);
    f.main.querySelector('[data-k="retry"]')!.addEventListener('click', () => lobby());
    return;
  }
  const r = view.round;
  const open = r && r.phase !== 'reveal' && r.phase !== 'noai';
  f.render(`
    <section class="v-card vr-lobby">
      <p class="v-kicker">${name(0)} &amp; ${name(1)}</p>
      <h2 class="v-h2">Le Vrai</h2>
      <p class="v-body">${open ? `Round ${r!.n} is under way.` : 'Five questions. Answer about yourself, then find your person’s real answer among the fakes.'}</p>
      ${view.last ? `<p class="vr-scores"><span>Last round <b>${view.last.metres}&#8202;m</b></span><span>Best <b>${view.best}&#8202;m</b></span></p>` : ''}
      <div class="v-actions v-stack">
        <button class="v-btn v-primary" data-k="go">${open ? 'Continue round ' + r!.n : 'New round'}</button>
        ${r?.phase === 'reveal' ? `<button class="v-btn v-secondary" data-k="again">See round ${r.n} again</button>` : ''}
      </div>
      <label class="vr-check"><input type="checkbox" data-k="shared" ${linked.shared ? 'checked' : ''}> We’re sharing one phone</label>
      <details class="vr-how">
        <summary>How to play</summary>
        <ul>
          <li>Five questions. You both answer about yourselves at the same time.</li>
          <li>If you like, write a bluff: a fake your person might fall for.</li>
          <li>The AI writes more fakes in your style, so each of your answers hides among four.</li>
          <li>Your person picks. Right first time scores 100, right on the second try 30.</li>
          <li>Fall for a bluff and you’ve been fooled. One shared total climbs the tower.</li>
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
  if (r.phase === 'noai') return noAi();
  if (r.phase === 'reveal') return reveal(0);
  if (r.phase === 'answer') {
    if (!r.answered[holder]) return answerScreen(0);
    if (linked.shared && !r.answered[other(holder)]) return cover(other(holder));
    return waiting('answer');
  }
  if (r.phase === 'writing') return waiting('writing');
  if (!r.spotted[holder]) return spotScreen(firstOpen(r));
  if (linked.shared && !r.spotted[other(holder)]) return cover(other(holder));
  return waiting('spot');
}

const firstOpen = (r: RoundView) => Math.max(0, r.spot!.findIndex((s) => !s.skipped && s.real === null));

function cover(next: Who) {
  setScreen('cover');
  f.render(`
    <section class="v-card">
      <p class="v-kicker">One phone</p>
      <h2 class="v-h2">Hand it to ${name(next)}</h2>
      <p class="v-body">${name(other(next))}, no peeking: the next screens are ${name(next)}’s.</p>
      <div class="v-actions v-stack"><button class="v-btn v-primary" data-k="ready">I’m ${name(next)}</button></div>
    </section>`);
  f.main.querySelector('[data-k="ready"]')!.addEventListener('click', () => {
    holder = next;
    go();
  });
}

function noAi() {
  setScreen('noai');
  f.render(`
    <section class="v-card">
      <h2 class="v-h2">No fakes tonight</h2>
      <p class="v-body">Le Vrai needs the AI tonight. Try Fréquence or Même Mot.</p>
      <div class="v-actions v-stack">
        <button class="v-btn v-primary" data-k="frequence">Play Fréquence</button>
        <button class="v-btn v-secondary" data-k="meme">Play Même Mot</button>
        <button class="v-btn v-quiet" data-k="new">Try a new round</button>
      </div>
    </section>`);
  f.main.querySelector('[data-k="frequence"]')!.addEventListener('click', () => switchTo('frequence'));
  f.main.querySelector('[data-k="meme"]')!.addEventListener('click', () => switchTo('meme'));
  f.main.querySelector('[data-k="new"]')!.addEventListener('click', async () => {
    try {
      view = await api('new');
      go(false);
    } catch (e) {
      fail(e);
    }
  });
}

// ---------- answer ----------

function answerScreen(i: number, error = '') {
  const r = view.round!;
  const q = r.questions[i];
  const d = loadDraft(r, holder);
  const last = i === VR_Q - 1;
  const showBluff = !!d.bluffs[i];
  setScreen('answer');
  scene.ambient(false);
  f.render(`
    <section class="v-card vr-card">
      <div class="vr-top"><span class="v-kicker">${linked.shared ? `${name(holder)} · ` : ''}Question ${i + 1} of ${VR_Q}</span>${dots(i)}</div>
      <form class="v-form vr-form" novalidate>
        <label class="vr-q" for="vr-ans">${esc(q.forMe)}</label>
        <input class="v-input" id="vr-ans" maxlength="${LIMITS.answer}" autocomplete="off" placeholder="Your answer" value="${esc(d.answers[i])}">
        <p class="vr-hint">Short and true works best. The fakes copy your style.</p>
        <button class="vr-bluffl" type="button" data-k="bluff" ${showBluff ? 'hidden' : ''}>Add a bluff (optional)</button>
        <div class="vr-bluff" ${showBluff ? '' : 'hidden'}>
          <label class="v-label" for="vr-bluff">Your bluff</label>
          <input class="v-input" id="vr-bluff" maxlength="${VR_BLUFF_MAX}" autocomplete="off" placeholder="A fake your person might believe" value="${esc(d.bluffs[i])}">
        </div>
        <p class="v-error" role="alert">${esc(error)}</p>
        <div class="v-actions vr-split">
          <button class="v-btn v-quiet" type="button" data-k="back">${i ? 'Back' : 'Later'}</button>
          <button class="v-btn v-primary" type="submit">${last ? 'Lock in' : 'Next'}</button>
        </div>
      </form>
    </section>`);
  const ans = f.main.querySelector<HTMLInputElement>('#vr-ans')!;
  const bluff = f.main.querySelector<HTMLInputElement>('#vr-bluff')!;
  const keep = () => {
    d.answers[i] = ans.value;
    d.bluffs[i] = bluff.value;
    saveDraft(r, holder, d);
  };
  [ans, bluff].forEach((el) => el.addEventListener('input', keep));
  if (!d.answers[i]) ans.focus({ preventScroll: true });
  f.main.querySelector('[data-k="bluff"]')!.addEventListener('click', (e) => {
    (e.currentTarget as HTMLElement).hidden = true;
    (f.main.querySelector('.vr-bluff') as HTMLElement).hidden = false;
    bluff.focus();
  });
  f.main.querySelector('[data-k="back"]')!.addEventListener('click', () => (keep(), i ? answerScreen(i - 1) : lobby()));
  f.main.querySelector('form')!.addEventListener('submit', async (e) => {
    e.preventDefault();
    keep();
    if (!d.answers[i].trim()) return void (f.main.querySelector('.v-error')!.textContent = 'Answer this one first.');
    if (!last) return answerScreen(i + 1);
    const gap = d.answers.findIndex((a) => !a.trim());
    if (gap >= 0) return answerScreen(gap, 'This one still needs your answer.');
    const btn = f.main.querySelector<HTMLButtonElement>('[type="submit"]')!;
    btn.disabled = true;
    try {
      view = await api('answer', { round: r.id, ...d });
      try {
        localStorage.removeItem(draftKey(r, holder));
      } catch {
        /* fine */
      }
      await go(false);
    } catch (err) {
      btn.disabled = false;
      if (err instanceof ApiError && typeof err.extra?.q === 'number') return answerScreen(err.extra.q, err.message);
      fail(err);
    }
  });
}

// ---------- waiting ----------

function waiting(what: 'answer' | 'writing' | 'spot') {
  const r = view.round!;
  const o = other(holder);
  setScreen('waiting');
  scene.ambient(true);
  const line = what === 'writing' ? 'Writing fakes…' : what === 'answer' ? `Waiting for ${name(o)}…` : `Waiting for ${name(o)} to finish spotting…`;
  f.render(`
    <section class="v-card">
      <p class="v-kicker">Round ${r.n}</p>
      <p class="v-wait"><span class="pulse"></span>${line}</p>
      ${what === 'writing' ? '<p class="v-hint">The AI is writing fakes in each of your styles. A few seconds.</p>' : ''}
      <div class="v-actions"><button class="v-btn v-quiet" data-k="lobby">Lobby</button></div>
    </section>`);
  f.main.querySelector('[data-k="lobby"]')!.addEventListener('click', () => lobby());
  if (gallery) return;
  stopPoll = poll(async () => {
    const v = await api('state', {}, holder);
    const nr = v.round;
    if (!nr || nr.id !== r.id || nr.phase !== r.phase || nr.answered.join() !== r.answered.join() || nr.spotted.join() !== r.spotted.join()) {
      view = v;
      return go(false);
    }
  }, what === 'writing' ? 1500 : 2500);
}

// ---------- spot it ----------

function spotScreen(i: number) {
  const r = view.round!;
  const s = r.spot![i];
  const o = other(holder);
  const finished = s.skipped || s.real !== null;
  const nextOpen = r.spot!.findIndex((x, k) => k > i && !x.skipped && x.real === null);
  const anyOpen = r.spot!.some((x) => !x.skipped && x.real === null);
  setScreen('spot');
  scene.ambient(false);
  const wrongLeft = s.tries - s.picks.length;
  const status = s.skipped
    ? '<p class="vr-status">No fakes tonight for this one.</p>'
    : s.real === null
      ? s.picks.length
        ? `<p class="vr-status vr-again" role="status">Not that one. ${wrongLeft === 1 ? 'One more try.' : ''}</p>`
        : ''
      : `<p class="vr-status tier-${s.tier}" role="status"><span class="vr-tname">${TIERS[s.tier!].name}</span> <span class="vr-pts">+${TIERS[s.tier!].points}</span>${s.bluff !== null && s.bluff >= 0 && s.picks.includes(s.bluff) ? ` <span class="vr-fooled">Fooled by ${name(o)}!</span>` : ''}</p>`;
  f.render(`
    <section class="v-card vr-card">
      <div class="vr-top"><span class="v-kicker">${linked.shared ? `${name(holder)} · ` : ''}${name(o)}’s answer ${i + 1} of ${VR_Q}</span>${dots(i)}</div>
      <p class="vr-ask">Which is ${name(o)}’s real answer?</p>
      <p class="vr-q vr-q-small">${esc(r.questions[i].forThem)}</p>
      ${
        s.skipped
          ? ''
          : `<div class="vr-opts${finished ? ' is-done' : ''}">${s.opts
              .map((t, k) => {
                const tried = s.picks.includes(k);
                const cls = k === s.real ? 'real' : tried ? 'wrong' : '';
                return `<button type="button" class="vr-opt ${cls}" data-k="${k}" ${tried || finished ? 'disabled' : ''}>${esc(t)}${finished && k === s.bluff ? `<span class="vr-tag">${name(o)}’s bluff</span>` : ''}</button>`;
              })
              .join('')}</div>`
      }
      ${status}
      <p class="v-error" role="alert"></p>
      <div class="v-actions vr-split">
        <button class="v-btn v-quiet" type="button" data-k="back">${i ? 'Back' : 'Lobby'}</button>
        ${finished ? `<button class="v-btn v-primary" type="button" data-k="next">${nextOpen >= 0 || (i < VR_Q - 1 && anyOpen) ? 'Next' : 'Done'}</button>` : ''}
      </div>
    </section>`);
  f.main.querySelectorAll<HTMLButtonElement>('.vr-opt:not([disabled])').forEach((b) =>
    b.addEventListener('click', async () => {
      f.main.querySelectorAll<HTMLButtonElement>('.vr-opt').forEach((x) => (x.disabled = true));
      try {
        view = await api('pick', { round: r.id, q: i, index: Number(b.dataset.k) }, holder);
        const ns = view.round?.spot?.[i];
        if (ns && ns.real === Number(b.dataset.k) && ns.picks.length === 1 && ns.tier === 'same') scene.set({ lights: 0.9, cascade: true });
        spotScreen(i);
        if (ns && ns.real !== Number(b.dataset.k)) f.main.querySelector(`.vr-opt[data-k="${b.dataset.k}"]`)?.classList.add('shake');
      } catch (err) {
        fail(err);
        f.main.querySelectorAll<HTMLButtonElement>('.vr-opt:not(.wrong)').forEach((x) => (x.disabled = false));
      }
    }),
  );
  f.main.querySelector('[data-k="back"]')!.addEventListener('click', () => (i ? spotScreen(i - 1) : lobby()));
  f.main.querySelector('[data-k="next"]')?.addEventListener('click', () => {
    if (i < VR_Q - 1) return spotScreen(i + 1);
    if (anyOpen) return spotScreen(firstOpen(r));
    go();
  });
}

// ---------- reveal: ten items, alternating ----------

function reveal(k: number) {
  stopPolling();
  const r = view.round!;
  if (!r.sides) return void go();
  if (k >= VR_Q * 2) return summary();
  const a = (k % 2) as Who;
  const q = Math.floor(k / 2);
  const s = r.sides[a][q];
  if (s.skipped) return reveal(k + 1);
  const g = other(a);
  setScreen('reveal');
  scene.ambient(false);
  const canSay = linked.shared || a === holder;
  const first = s.picks[0];
  const line =
    s.bluff >= 0 && s.picks.includes(s.bluff)
      ? `Fooled by ${name(a)}!`
      : s.tier === 'same'
        ? `${name(g)} saw through it first time.`
        : s.tier === 'lukewarm'
          ? `${name(g)} got there on the second try.`
          : `${name(g)} didn’t find it.`;
  f.render(`
    <section class="v-card vr-card vr-reveal">
      <div class="vr-top"><span class="v-kicker">${name(a)}’s answer · ${q + 1} of ${VR_Q}</span>${dots(k, VR_Q * 2)}</div>
      <p class="vr-q vr-q-small">${esc(r.questions[q][a === holder ? 'forMe' : 'forThem'])}</p>
      <p class="vr-real">${esc(s.answer)}</p>
      <ul class="vr-list">${s.opts
        .map((t, i) => {
          const tags = [
            i === s.real ? '<span class="vr-tag real">Real</span>' : '',
            i === s.bluff ? `<span class="vr-tag">${name(a)}’s bluff</span>` : '',
            s.picks.includes(i) ? `<span class="vr-tag pick">${name(g)}’s ${i === first ? 'pick' : 'second pick'}</span>` : '',
            s.alsoTrue.includes(i) ? '<span class="vr-tag real">True too</span>' : '',
          ].join('');
          const btn = canSay && i !== s.real && i !== s.bluff && !s.alsoTrue.includes(i) && s.picks.includes(i) ? `<button class="vr-true" type="button" data-i="${i}">That one’s true too</button>` : '';
          return `<li class="${i === s.real ? 'is-real' : ''}"><span class="vr-otext">${esc(t)}</span>${tags}${btn}</li>`;
        })
        .join('')}</ul>
      <p class="vr-status tier-${s.tier}"><span class="vr-tname">${TIERS[s.tier!].name}</span> <span class="vr-pts">+${TIERS[s.tier!].points}</span> <span class="vr-line">${line}</span></p>
      <p class="v-error" role="alert"></p>
      <div class="v-actions vr-split">
        <button class="v-btn v-quiet" type="button" data-k="back">${k ? 'Back' : 'Lobby'}</button>
        <button class="v-btn v-primary" type="button" data-k="next">${k >= VR_Q * 2 - 1 ? 'See the climb' : 'Next'}</button>
      </div>
    </section>`);
  f.main.querySelectorAll<HTMLButtonElement>('.vr-true').forEach((b) =>
    b.addEventListener('click', async () => {
      b.disabled = true;
      try {
        view = await api('also-true', { round: r.id, q, index: Number(b.dataset.i) }, a);
        reveal(k);
      } catch (e) {
        b.disabled = false;
        fail(e);
      }
    }),
  );
  f.main.querySelector('[data-k="back"]')!.addEventListener('click', () => {
    let j = k - 1;
    while (j >= 0 && r.sides![(j % 2) as Who][Math.floor(j / 2)].skipped) j--;
    return j >= 0 ? reveal(j) : lobby();
  });
  f.main.querySelector('[data-k="next"]')!.addEventListener('click', () => reveal(k + 1));
}

// ---------- summary ----------

function summary() {
  stopPolling();
  const r = view.round!;
  const s = r.summary!;
  setScreen('summary');
  const tiers = ([0, 1] as Who[]).flatMap((a) => r.sides![a].filter((x) => !x.skipped).map((x) => x.tier!));
  const fooled = ([0, 1] as Who[]).flatMap((a) => r.sides![a].filter((x) => x.bluff >= 0 && x.picks.includes(x.bluff)).map(() => a));
  f.render(`
    <section class="v-card vr-summary">
      <p class="v-kicker">Round ${r.n} · together</p>
      <p class="vr-metres"><span class="vr-count">0</span>&#8202;m</p>
      <p class="v-body">Up to ${landmarkFor(s.metres)}. ${esc(s.rating)}</p>
      <ol class="pips vr-sumpips" aria-label="${tiers.map((t) => TIERS[t].name).join(', ')}">${tiers.map((t) => `<li class="pip tier-${t}"></li>`).join('')}</ol>
      ${fooled.length ? `<p class="v-hint">${fooled.map((a) => `${name(a)}’s bluff worked`).join('. ')}.</p>` : ''}
      <div class="v-actions v-stack">
        <button class="v-btn v-primary" data-k="new">New round</button>
        <button class="v-btn v-secondary" data-k="copy">Copy result</button>
        <button class="v-btn v-quiet" data-k="lobby">Lobby</button>
      </div>
      <p class="v-hint" role="status"></p>
    </section>`);
  const pct = s.max ? s.total / s.max : 0;
  scene.set({ sky: 0.3 + 0.6 * pct, height: 0, marker: true, animate: false, camera: 'tower' });
  setTimeout(() => scene.set({ height: s.metres, lights: 0.15 + 0.85 * pct, cascade: true }), 300);
  countUp(f.main.querySelector('.vr-count')!, s.metres);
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
    const text = shareCard('Le Vrai', new Date(s.date), tiers, s.metres);
    const hints = f.main.querySelectorAll('.v-hint');
    const hint = hints[hints.length - 1];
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
  const Q = ['Which city would you teleport to for one evening?', 'Apart from {p}, who knows you best?', 'What do you order when you can’t decide?', 'Where do you go to think?', 'What would you learn if you had a free year?'];
  const questions = Q.map((q, k) => ({ id: 'q' + k, kind: 'A thing', forMe: q.replace('{p}', 'Max'), forThem: q.replace('{p}', 'Léa') }));
  const spot: Spot[] = [
    { skipped: false, opts: ['Kyoto', 'Lisbon', 'Marrakech', 'Oslo'], picks: [], tries: 2, real: null, bluff: null, tier: null },
    { skipped: false, opts: ['My brother', 'Inès from school', 'My mum', 'Our neighbour Paul'], picks: [], tries: 2, real: null, bluff: null, tier: null },
    { skipped: false, opts: ['Biryani', 'Ramen', 'Green curry', 'Pho'], picks: [], tries: 2, real: null, bluff: null, tier: null },
    { skipped: true, opts: [], picks: [], tries: 1, real: null, bluff: null, tier: null },
    { skipped: false, opts: ['The cello', 'Pottery', 'Japanese', 'Sailing'], picks: [], tries: 2, real: null, bluff: null, tier: null },
  ];
  if (screen === 'spot-wrong') spot[0].picks = [2];
  if (screen === 'spot-right') Object.assign(spot[0], { picks: [1], real: 1, bluff: 3, tier: 'same' });
  if (screen === 'spot-fooled') Object.assign(spot[0], { picks: [3, 1], real: 1, bluff: 3, tier: 'lukewarm' });
  const side = (answer: string, opts: string[], real: number, bluff: number, picks: number[], tier: TierKey): Side => ({ opts, real, bluff, skipped: false, answer, picks, alsoTrue: [], tier });
  const sides: [Side[], Side[]] = [
    [
      side('Lisbon', ['Kyoto', 'Lisbon', 'Marrakech', 'Oslo'], 1, 3, [3, 1], 'lukewarm'),
      side('My sister', ['My sister', 'My brother', 'Inès', 'My dad'], 0, 1, [0], 'same'),
      side('Pad thai', ['Pizza', 'Pad thai', 'Sushi', 'Tacos'], 1, -1, [1], 'same'),
      side('The river', ['The river', 'The roof', 'The car', 'The park'], 0, -1, [2, 3], 'far'),
      side('The cello', ['Pottery', 'Japanese', 'The cello', 'Sailing'], 2, -1, [2], 'same'),
    ],
    [
      side('Kyoto', ['Kyoto', 'Lisbon', 'Rome', 'Oslo'], 0, -1, [0], 'same'),
      side('My mum', ['My brother', 'Inès', 'My mum', 'Paul'], 2, -1, [2], 'same'),
      side('Biryani', ['Biryani', 'Ramen', 'Curry', 'Pho'], 0, 2, [2, 0], 'lukewarm'),
      { opts: [], real: -1, bluff: -1, skipped: true, answer: 'The gym', picks: [], alsoTrue: [], tier: null },
      side('Sailing', ['Pottery', 'Japanese', 'Cello', 'Sailing'], 3, -1, [3], 'same'),
    ],
  ];
  const reveal = screen.startsWith('reveal') || screen === 'summary';
  const total = reveal ? sides.flat().filter((s) => !s.skipped).reduce((t, s) => t + TIERS[s.tier!].points, 0) : 0;
  return {
    names: ['Léa', 'Max'],
    who: 0,
    best: 240,
    last: { n: 2, metres: 190 },
    round: {
      id: 'sample',
      n: 3,
      phase: reveal ? 'reveal' : screen.startsWith('spot') ? 'spot' : screen === 'writing' ? 'writing' : screen === 'noai' ? 'noai' : 'answer',
      questions,
      mine: null,
      answered: [!screen.startsWith('answer'), true],
      spotted: [reveal, reveal],
      aiFailed: [false, false],
      spot: reveal || screen.startsWith('spot') ? spot : null,
      sides: reveal ? sides : null,
      summary: reveal ? { total, max: 900, metres: Math.round((330 * total) / 900), rating: 'Très synchro.', date: Date.now() } : null,
    },
  };
}

/** In sample mode a pick answers locally: option 1 is real, option 3 is the bluff. */
function sampleAfter(action: string, extra: Record<string, unknown>): View {
  if (action !== 'pick') return view ?? sample(gallery!);
  const s = view.round!.spot![extra.q as number];
  const i = extra.index as number;
  s.picks.push(i);
  if (i === 1 || s.picks.length >= s.tries) Object.assign(s, { real: 1, bluff: 3, tier: i === 1 ? (s.picks.length === 1 ? 'same' : 'lukewarm') : 'far' });
  return view;
}

function galleryScreen(g: string) {
  const k = Number(new URLSearchParams(location.search).get('k') ?? 0);
  if (g === 'lobby') return lobby();
  if (g.startsWith('answer')) return answerScreen(g === 'answer-bluff' ? 1 : 0);
  if (g === 'writing') return waiting('writing');
  if (g === 'cover') return cover(1);
  if (g === 'noai') return noAi();
  if (g.startsWith('spot')) return spotScreen(0);
  if (g === 'summary') return summary();
  return reveal(k);
}

start();
