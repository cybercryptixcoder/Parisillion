import '@fontsource/gloock/400.css';
import '@fontsource-variable/sofia-sans/wght.css';
import '@fontsource-variable/sofia-sans-condensed/wght.css';
import './style.css';

import { api, ApiError, type CoupleState, type GuessView, type RoundView } from './api';
import { device, drafts, formatKey, type Linked } from './device';
import { scene } from './scene';
import { GUESS_SECONDS, heightFor, levelFor, LIMITS, MAX_POINTS, ROUND_SIZE, TIER_ORDER, TIERS, type TierKey } from './shared/game';
import { SLOTS } from './shared/questions';
import { filledCount } from './shared/couple';
import { mapPrompt, mapScreen, readMapForm } from './couplemap';

// ---------- state ----------

type Screen = 'home' | 'create' | 'invite' | 'enterKey' | 'join' | 'lobby' | 'answer' | 'guess' | 'results' | 'forget' | 'map';

interface GuessUi {
  i: number;
  phase: 'ask' | 'judging' | 'reveal' | 'selfscore';
  guess: string;
  result?: GuessView;
  error?: string;
  capAnswer?: string;
  capMessage?: string;
}

const app = {
  screen: 'home' as Screen,
  linked: null as Linked | null,
  state: null as CoupleState | null,
  joining: null as { key: string; names: [string, string] } | null,
  answerIndex: 0,
  answers: [] as string[],
  /** Optional "because" for each answer. */
  whys: [] as string[],
  /** Couple map screen: opened before the first round, or skipped this visit. */
  map: { first: false, skipped: false, busy: false, error: '' },
  /** Recap row whose "it was closer" choices are open. */
  bumpOpen: -1,
  guessUi: null as GuessUi | null,
  busy: false,
  notice: '',
  error: '',
};

const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
const $ = <T extends Element = HTMLElement>(sel: string, root: ParentNode = document) => root.querySelector<T>(sel);

function esc(s: string): string {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

const arr = (n: number) => `${n}<sup>${n === 1 ? 'er' : 'e'}</sup>&#8202;Arr<sup>t</sup>`;
const slotName = (slot: string) => SLOTS.find((s) => s.slot === slot)?.name ?? '';
const sum = (gs: GuessView[]) => gs.reduce((a, g) => a + g.points, 0);

function me(): string {
  const s = app.state;
  return s ? s.names[s.who] : '';
}
function them(): string {
  const s = app.state;
  return s ? s.names[s.who === 0 ? 1 : 0] : '';
}
function linkFor(key: string): string {
  return `${location.origin}/#c=${key}`;
}

// ---------- shell ----------

function boot() {
  document.body.innerHTML = `
    ${scene.markup()}
    <div class="shell">
      <header class="top">
        <button class="wordmark" type="button" data-act="home">Parisillion</button>
        <ol class="dots" aria-label="Progress"></ol>
        <div class="alti" aria-label="Height climbed">${scene.altimeter()}<span class="alti-m">0&#8202;m</span></div>
      </header>
      <main id="screen" tabindex="-1"></main>
      <footer class="credit">A project by Shreyas Naik. <a href="/privacy.html">Privacy</a></footer>
    </div>
    <p class="sr-only" aria-live="polite" id="live"></p>`;
  scene.init();
  document.addEventListener('click', onClick);
  document.addEventListener('submit', onSubmit);
  document.addEventListener('input', onInput);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && (app.screen === 'lobby' || app.screen === 'results')) refresh();
  });

  const params = new URLSearchParams(location.hash.slice(1));
  const key = params.get('c');
  if (location.hash) history.replaceState(null, '', location.pathname);
  if (params.get('g')) app.notice = 'That link is from an earlier version of Parisillion. Start a new game below.';
  app.linked = device.current();
  if (key) {
    openKey(key);
    return;
  }
  show('home');
}

function announce(text: string) {
  const live = $('#live');
  if (live) live.textContent = text;
}

function show(screen: Screen) {
  stopTimer();
  stopPolling();
  app.screen = screen;
  document.body.dataset.screen = screen;
  document.body.dataset.phase = screen === 'guess' ? (app.guessUi?.phase ?? '') : '';
  $('#screen')!.innerHTML = render[screen]();
  setDots(screen);
  after[screen]?.();
  scene.ambient(['home', 'lobby', 'results', 'invite', 'join'].includes(screen));
  window.scrollTo({ top: 0 });
}

function setDots(screen: Screen) {
  const ol = $('.dots')!;
  const r = app.state?.round;
  let states: string[] = [];
  if (screen === 'answer' && r) states = r.questions.map((_, i) => (i === app.answerIndex ? 'now' : app.answers[i]?.trim() ? 'done' : 'todo'));
  if ((screen === 'guess' || screen === 'results') && r) {
    const mine = screen === 'results' && r.final ? r.final.guesses[app.state!.who] : r.mine;
    states = r.questions.map(
      (_, i) => mine[i]?.tier ?? (screen === 'guess' && i === app.guessUi?.i && app.guessUi?.phase !== 'reveal' ? 'now' : 'todo'),
    );
  }
  ol.innerHTML = states
    .map((s, i) => `<li class="dot dot-${s}"><span class="sr-only">Question ${i + 1}: ${s in TIERS ? TIERS[s as TierKey].name : s}</span></li>`)
    .join('');
}

// ---------- loading ----------

async function openKey(raw: string) {
  const key = raw.toLowerCase().replace(/[^a-z0-9]/g, '');
  const known = device.all().find((l) => l.key === key);
  if (known) {
    app.linked = known;
    device.remember(known);
    await loadLobby();
    return;
  }
  try {
    const s = await api.state(key, 0);
    app.joining = { key: s.key, names: s.names };
    show('join');
  } catch (e) {
    app.notice = e instanceof Error ? e.message : 'That key didn’t open a game.';
    show(app.screen === 'enterKey' ? 'enterKey' : 'home');
  }
}

async function loadLobby() {
  const l = app.linked;
  if (!l) return show('home');
  try {
    app.state = await api.state(l.key, l.who);
    device.update(l.key, { names: app.state.names });
    show('lobby');
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) {
      device.forget(l.key);
      app.linked = device.current();
      app.notice = 'That couple no longer exists. It may have been forgotten.';
      show('home');
      return;
    }
    app.notice = e instanceof Error ? e.message : 'Couldn’t load your game.';
    show('home');
  }
}

const fingerprint = (s: CoupleState | null) => JSON.stringify(s?.round ? [s.round.n, s.round.answered, s.round.guessed] : null);

async function refresh() {
  const l = app.linked;
  if (!l || app.busy) return;
  try {
    const before = fingerprint(app.state);
    app.state = await api.state(l.key, l.who);
    if (before !== fingerprint(app.state) && (app.screen === 'lobby' || app.screen === 'results')) {
      show(app.screen);
      announce('Your game has updated.');
    }
  } catch {
    /* try again on the next tick */
  }
}

let poller = 0;
function startPolling() {
  stopPolling();
  poller = window.setInterval(() => document.visibilityState === 'visible' && refresh(), 4000);
}
function stopPolling() {
  clearInterval(poller);
  poller = 0;
}

// ---------- screens ----------

const render: Record<Screen, () => string> = {
  home: () => {
    const l = app.linked;
    const partner = l ? l.names[l.who === 0 ? 1 : 0] : '';
    return `
    <section class="screen home">
      <div class="home-hero">
        <h1 class="title">Parisillion</h1>
        <p class="lede">How well do you really know each other? Answer seven questions about yourselves, then guess what the other said. Close guesses climb the Eiffel Tower.</p>
        ${app.notice ? `<p class="notice" role="alert">${esc(app.notice)}</p>` : ''}
        <div class="actions stack">
          ${
            l
              ? `<button class="btn primary" type="button" data-act="continue">Continue with ${esc(partner)}</button>
                 <button class="btn secondary" type="button" data-act="create">Start with someone new</button>`
              : `<button class="btn primary" type="button" data-act="create">Start as a couple</button>`
          }
          <button class="btn quiet" type="button" data-act="enterKey">I have a couple key</button>
        </div>
      </div>
      <div class="how">
        <h2 class="how-title">How it works</h2>
        <ol class="how-steps">
          <li>Link up with your person. You get a couple key that keeps the two of you connected.</li>
          <li>Each of you answers seven questions about yourself, on your own phones or one shared phone.</li>
          <li>Then each of you guesses what the other said, 30 seconds a question. The closer you get, the higher you climb.</li>
        </ol>
        <p class="how-fine">Your names, answers and guesses are stored encrypted so you can keep playing, and you can delete them at any time. Guesses are scored by an AI model. <a href="/privacy.html">Privacy</a></p>
      </div>
    </section>`;
  },

  create: () => `
    <section class="screen create">
      <h2>Who’s playing?</h2>
      <form class="form" data-form="create" novalidate>
        <label class="label" for="nameA">Your name</label>
        <input class="input" id="nameA" maxlength="${LIMITS.name}" autocomplete="given-name" required>
        <label class="label" for="nameB">Your person’s name</label>
        <input class="input" id="nameB" maxlength="${LIMITS.name}" autocomplete="off" required>
        <p class="error" role="alert">${esc(app.error)}</p>
        <div class="actions">
          <button class="btn primary" type="submit" ${app.busy ? 'disabled aria-busy="true"' : ''}>${app.busy ? 'Linking…' : 'Link us'}</button>
          <button class="btn quiet" type="button" data-act="home">Back</button>
        </div>
      </form>
    </section>`,

  invite: () => {
    const s = app.state!;
    const share = 'share' in navigator;
    return `
    <section class="screen invite">
      <div class="lock-wrap">${scene.loveLock(s.names[0], s.names[1], false)}</div>
      <h2>You’re linked</h2>
      <p class="body">This is your couple key. Either of you can open your game with it on any device, whenever you want another round.</p>
      <p class="key-plaque" aria-label="Couple key ${s.key.split('').join(' ')}">${formatKey(s.key)}</p>
      <div class="actions stack">
        <button class="btn primary" type="button" data-act="sendLink">${share ? `Send ${esc(them())} the link` : `Copy the link for ${esc(them())}`}</button>
        <button class="btn secondary" type="button" data-act="sharedHere">${esc(them())} is here, we’ll share this phone</button>
        <button class="btn quiet" type="button" data-act="lobby">Continue</button>
      </div>
      <p class="hint" id="link-status" role="status"></p>
    </section>`;
  },

  enterKey: () => `
    <section class="screen enter-key">
      <h2>Open your game</h2>
      <form class="form" data-form="key" novalidate>
        <label class="label" for="key">Couple key</label>
        <input class="input key-input" id="key" maxlength="9" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="abcd-2345">
        <p class="error" role="alert">${esc(app.notice)}</p>
        <div class="actions">
          <button class="btn primary" type="submit">Open</button>
          <button class="btn quiet" type="button" data-act="home">Back</button>
        </div>
      </form>
    </section>`,

  join: () => {
    const j = app.joining!;
    return `
    <section class="screen join">
      <div class="lock-wrap small">${scene.loveLock(j.names[0], j.names[1], true)}</div>
      <h2>${esc(j.names[0])} &amp; ${esc(j.names[1])}</h2>
      <p class="body">Which one are you?</p>
      <div class="who-pick">
        <button class="btn secondary who" type="button" data-act="iam" data-who="0">${esc(j.names[0])}</button>
        <button class="btn secondary who" type="button" data-act="iam" data-who="1">${esc(j.names[1])}</button>
      </div>
      <button class="btn quiet" type="button" data-act="iam" data-who="0" data-shared="1">We’re sharing one phone</button>
    </section>`;
  },

  lobby: () => {
    const s = app.state!;
    const r = s.round;
    const l = app.linked!;
    const T = esc(them());
    const o = s.who === 0 ? 1 : 0;
    let card = '';
    if (!r || r.phase === 'done') {
      const next = (r?.n ?? 0) + 1;
      card = `
        ${r?.final ? `<p class="summary">Round ${r.n}: ${esc(s.names[0])} climbed ${heightFor(r.final.scores[0])}&#8202;m, ${esc(s.names[1])} ${heightFor(r.final.scores[1])}&#8202;m.</p>` : ''}
        <p class="status">${r ? 'Ready for another?' : 'Your first round is seven questions about yourselves.'}</p>
        <div class="actions stack">
          <button class="btn primary" type="button" data-act="newRound">Start round ${next}</button>
          ${r?.final ? `<button class="btn secondary" type="button" data-act="results">See round ${r.n} again</button>` : ''}
        </div>`;
    } else if (r.phase === 'answer') {
      card = `
        <p class="status">Round ${r.n}. ${r.answered[o] ? `${T} has answered. Your turn.` : 'Seven questions about you are waiting.'}</p>
        <div class="actions stack"><button class="btn primary" type="button" data-act="answer">Answer my questions</button></div>`;
    } else if (r.phase === 'waitAnswers') {
      card = `
        <p class="status waiting"><span class="pulse" aria-hidden="true"></span>Your answers are locked. Waiting for ${T} to answer.</p>
        <div class="actions stack">
          ${
            l.shared
              ? `<button class="btn primary" type="button" data-act="switch">Pass the phone to ${T}</button>`
              : `<button class="btn secondary" type="button" data-act="sendLink">Send ${T} the link</button>`
          }
        </div>`;
    } else if (r.phase === 'guess') {
      const k = r.mine.length;
      card = `
        <p class="status">Round ${r.n}. ${T} has answered. Guess what ${T} said, 30 seconds a question.</p>
        <div class="actions stack"><button class="btn primary" type="button" data-act="guess">${k ? `Keep guessing (${k} of ${ROUND_SIZE} done)` : 'Start guessing'}</button></div>`;
    } else if (r.phase === 'waitGuesses') {
      card = `
        <p class="status">You climbed <strong>${heightFor(sum(r.mine))}&#8202;m</strong> this round.</p>
        <p class="status waiting"><span class="pulse" aria-hidden="true"></span>${T} is still guessing your answers (${r.guessed[o]} of ${ROUND_SIZE}).</p>
        <div class="actions stack">
          ${l.shared ? `<button class="btn primary" type="button" data-act="switch">Pass the phone to ${T}</button>` : ''}
          <button class="btn secondary" type="button" data-act="results">See my guesses</button>
        </div>`;
    }
    const hist = s.history;
    return `
    <section class="screen lobby">
      <p class="kicker">${l.shared ? `Playing as ${esc(me())} on a shared phone` : `You’re ${esc(me())}`}</p>
      <h2 class="couple">${esc(s.names[0])} &amp; ${esc(s.names[1])}</h2>
      ${app.notice ? `<p class="notice" role="alert">${esc(app.notice)}</p>` : ''}
      <div class="card">${card}</div>
      ${mapPrompt(s)}
      ${
        hist.length
          ? `<div class="history"><h3>Your rounds</h3><ol>${hist
              .slice()
              .reverse()
              .map(
                (h) =>
                  `<li><span class="h-n">Round ${h.n}</span><span>${esc(s.names[0])} ${heightFor(h.scores[0])}&#8202;m</span><span>${esc(s.names[1])} ${heightFor(h.scores[1])}&#8202;m</span></li>`,
              )
              .join('')}</ol></div>`
          : ''
      }
      <div class="couple-tools">
        <p class="key-line">Couple key <button class="key-chip" type="button" data-act="copyKey" aria-label="Copy couple key ${formatKey(s.key)}">${formatKey(s.key)}</button></p>
        <p class="hint" id="key-status" role="status"></p>
        <div class="tool-row">
          ${l.shared ? `<button class="btn quiet" type="button" data-act="switch">Switch to ${T}</button>` : ''}
          <button class="btn quiet danger" type="button" data-act="askForget">Forget us</button>
        </div>
      </div>
    </section>`;
  },

  answer: () => {
    const r = app.state!.round!;
    const i = app.answerIndex;
    const q = r.questions[i];
    const last = i === ROUND_SIZE - 1;
    return `
    <section class="screen answer">
      <p class="kicker">Answer as yourself. ${esc(them())} will guess.</p>
      <div class="plaque">
        <div class="plaque-top"><span class="arr">${arr(i + 1)}</span><span class="count">${slotName(q.slot)}</span></div>
        <p class="q">${esc(q.ask)}</p>
        <p class="kind">${esc(q.kind)}</p>
      </div>
      <form class="field" data-form="answer" novalidate>
        <label class="sr-only" for="ans">Your answer</label>
        <input class="input" id="ans" maxlength="${LIMITS.answer}" placeholder="${esc(q.kind)}" autocomplete="off" enterkeyhint="${last ? 'done' : 'next'}" value="${esc(app.answers[i] ?? '')}">
        <label class="sr-only" for="why">Because (optional)</label>
        <input class="input why" id="why" maxlength="${LIMITS.answer}" placeholder="Because… (optional, helps the judge)" autocomplete="off" enterkeyhint="${last ? 'done' : 'next'}" value="${esc(app.whys[i] ?? '')}">
        <p class="error" role="alert">${esc(app.error)}</p>
        <div class="actions split">
          ${i > 0 ? '<button class="btn quiet" type="button" data-act="prevAnswer">Back</button>' : '<button class="btn quiet" type="button" data-act="lobby">Later</button>'}
          <button class="btn primary" type="submit" ${app.busy ? 'disabled aria-busy="true"' : ''}>${last ? (app.busy ? 'Locking…' : 'Lock my answers') : 'Next'}</button>
        </div>
      </form>
    </section>`;
  },

  guess: () => {
    const r = app.state!.round!;
    const g = app.guessUi!;
    const q = r.questions[g.i];
    const revealed = g.phase === 'reveal' || g.phase === 'selfscore';
    const res = g.result;
    const tier = res ? TIERS[res.tier] : null;
    const last = g.i === ROUND_SIZE - 1;
    return `
    <section class="screen guess">
      <p class="kicker">${esc(them())} was asked</p>
      <div class="flip${revealed ? ' turned' : ''}" id="flip">
        <div class="plaque face front" ${revealed ? 'aria-hidden="true"' : ''}>
          <div class="plaque-top"><span class="arr">${arr(g.i + 1)}</span><span class="clock" id="clock" aria-hidden="true">${GUESS_SECONDS}&#8202;s</span></div>
          <p class="q">${esc(q.theirs)}</p>
          <p class="kind">${esc(q.kind)}</p>
          <div class="fuse" aria-hidden="true"><i id="fuse"></i></div>
        </div>
        <div class="plaque face back" ${revealed ? '' : 'aria-hidden="true"'}>
          ${
            revealed
              ? `<p class="said">${esc(them())} said</p>
                 <p class="answer-text">${esc(res?.answer ?? g.capAnswer ?? '')}</p>
                 ${res?.why ? `<p class="because">because ${esc(res.why)}</p>` : ''}
                 <p class="yours">You guessed <span>${g.guess ? esc(g.guess) : 'nothing'}</span></p>
                 ${
                   tier
                     ? `<div class="verdict tier-${tier.key}"><p class="tier-name">${tier.name}</p><p class="tier-points">+${tier.points}</p></div>
                        ${res!.note ? `<p class="note">${esc(res!.note)}</p>` : ''}
                        ${res!.sure === false && res!.tier !== 'same' ? `<p class="unsure">A close call. ${esc(them())} can raise it after the round.</p>` : ''}
                        <p class="ask-why">${res!.tier === 'same' ? `Tell ${esc(them())} how you knew.` : `Ask ${esc(them())} why.`}</p>`
                     : ''
                 }`
              : ''
          }
        </div>
      </div>
      ${
        g.phase === 'ask' || g.phase === 'judging'
          ? `<form class="field" data-form="guess" novalidate>
              <label class="sr-only" for="g">Your guess</label>
              <input class="input" id="g" maxlength="${LIMITS.answer}" placeholder="What did ${esc(them())} say?" autocomplete="off" enterkeyhint="send" value="${esc(g.guess)}" ${g.phase === 'judging' ? 'readonly' : ''}>
              <p class="error" role="alert">${g.error ? esc(g.error) : ''}</p>
              <div class="actions">
                <button class="btn primary" type="submit" ${g.phase === 'judging' ? 'disabled aria-busy="true"' : ''}>${
                  g.phase === 'judging'
                    ? '<span class="dots-loading" aria-hidden="true"><i></i><i></i><i></i></span><span class="sr-only">Scoring</span>'
                    : g.error
                      ? 'Try again'
                      : 'Guess'
                }</button>
              </div>
            </form>`
          : ''
      }
      ${
        g.phase === 'selfscore'
          ? `<div class="selfscore"><p class="body">${esc(g.capMessage ?? '')}</p>
              <div class="tier-pick">${TIER_ORDER.filter((k) => k !== 'zut')
                .map((k) => `<button class="btn secondary small" type="button" data-act="self" data-tier="${k}">${TIERS[k].meaning}</button>`)
                .join('')}</div></div>`
          : ''
      }
      ${g.phase === 'reveal' ? `<div class="actions"><button class="btn primary" type="button" data-act="nextGuess" id="next-q">${last ? 'See how high you climbed' : 'Next question'}</button></div>` : ''}
    </section>`;
  },

  results: () => {
    const s = app.state!;
    const r = s.round!;
    const w = s.who;
    const o = w === 0 ? 1 : 0;
    if (!r.final) {
      const pts = sum(r.mine);
      const m = heightFor(pts);
      return `
      <section class="screen results">
        <p class="kicker">Round ${r.n}</p>
        <h2 class="climbed" tabindex="-1"><span class="climbed-m">${m}<span class="climbed-unit">m</span></span><span class="climbed-of">up the tower</span></h2>
        <p class="level">${levelFor(m)}. ${pts} of ${MAX_POINTS} points.</p>
        <p class="hearts">${r.mine.map((g) => TIERS[g.tier].heart).join('')}</p>
        <p class="status waiting"><span class="pulse" aria-hidden="true"></span>${esc(them())} is still guessing. You’ll see both sides when they finish.</p>
        <div class="actions stack"><button class="btn primary" type="button" data-act="lobby">Back to your game</button></div>
        ${recap(r, false)}
      </section>`;
    }
    const mm = heightFor(r.final.scores[w]);
    const tm = heightFor(r.final.scores[o]);
    return `
    <section class="screen results">
      <p class="kicker">Round ${r.n}</p>
      <h2 class="sr-only">How high you each climbed</h2>
      <div class="climbs" tabindex="-1">
        <div class="climb me"><p class="climb-who">You, guessing ${esc(them())}</p><p class="climb-m">${mm}<span>m</span></p><p class="hearts small">${r.final.guesses[w].map((g) => TIERS[g.tier].heart).join('')}</p></div>
        <div class="climb them"><p class="climb-who">${esc(them())}, guessing you</p><p class="climb-m">${tm}<span>m</span></p><p class="hearts small">${r.final.guesses[o].map((g) => TIERS[g.tier].heart).join('')}</p></div>
      </div>
      <p class="level">${mm === tm ? 'Dead level: you know each other equally well this round.' : `${mm > tm ? 'You' : esc(them())} climbed higher this round.`}</p>
      <div class="actions stack">
        <button class="btn primary" type="button" data-act="newRound">Start round ${r.n + 1}</button>
        <button class="btn secondary" type="button" data-act="shareResult">Share result</button>
        <button class="btn quiet" type="button" data-act="lobby">Back to your game</button>
      </div>
      <p class="hint" id="share-status" role="status"></p>
      ${recap(r, true)}
    </section>`;
  },

  map: () => mapScreen(app.state!, { first: app.map.first, busy: app.map.busy, error: app.map.error }),

  forget: () => `
    <section class="screen forget">
      <h2>Forget ${esc(app.state?.names[0] ?? '')} &amp; ${esc(app.state?.names[1] ?? '')}?</h2>
      <p class="body">This deletes your couple and every round, answer and guess, for both of you. It can’t be undone, and your couple key will stop working.</p>
      <div class="actions stack">
        <button class="btn danger-fill" type="button" data-act="doForget">Delete everything</button>
        <button class="btn quiet" type="button" data-act="lobby">Keep playing</button>
      </div>
    </section>`,
};

function recap(r: RoundView, both: boolean): string {
  const s = app.state!;
  const w = s.who;
  const o = w === 0 ? 1 : 0;
  const mineG = both ? r.final!.guesses[w] : r.mine;
  const theirG = both ? r.final!.guesses[o] : [];
  const myAnswers = both ? r.final!.answers[w] : [];
  const myWhys = both ? (r.final!.whys?.[w] ?? []) : [];
  // On my own answers I can raise a score the judge got wrong: I know what was close.
  const canBump = both && s.round?.id === r.id;
  const bump = (i: number, g: GuessView) => {
    if (!canBump || g.tier === 'zut' || g.tier === 'same') return '';
    if (app.bumpOpen !== i) return `<button class="btn quiet small bump" type="button" data-act="bumpOpen" data-i="${i}">It was closer</button>`;
    const higher = TIER_ORDER.filter((k) => TIERS[k].points > TIERS[g.tier].points);
    return `<div class="tier-pick bump-pick" role="group" aria-label="How close was ${esc(them())}?">${higher
      .map((k) => `<button class="btn secondary small" type="button" data-act="bump" data-i="${i}" data-tier="${k}">${TIERS[k].meaning}</button>`)
      .join('')}</div>`;
  };
  const row = (label: string, said: string, why: string, guesser: string, g?: GuessView, mine?: number) =>
    g
      ? `<div class="pair"><p class="pair-said"><span>${label}</span> ${esc(said)}${why ? ` <em class="because">because ${esc(why)}</em>` : ''}</p><p class="pair-guess tier-${g.tier}"><span class="chip"></span>${esc(guesser)} guessed ${
          g.guess ? `“${esc(g.guess)}”` : '<em>nothing</em>'
        }<b>+${g.points}</b></p>${g.judged ? `<p class="raised">Raised from ${TIERS[g.judged].name} by ${esc(mine === undefined ? them() : 'you')}</p>` : ''}${
          mine === undefined ? '' : bump(mine, g)
        }</div>`
      : '';
  return `<ol class="recap">${r.questions
    .map(
      (q, i) => `<li class="recap-item">
        <p class="recap-q"><span class="arr">${arr(i + 1)}</span> ${esc(q.ask)}</p>
        ${row(`${esc(them())} said`, mineG[i]?.answer ?? '', mineG[i]?.why ?? '', 'You', mineG[i])}
        ${both ? row('You said', myAnswers[i] ?? '', myWhys[i] ?? '', them(), theirG[i], i) : ''}
      </li>`,
    )
    .join('')}</ol>`;
}

// ---------- after render ----------

const after: Partial<Record<Screen, () => void>> = {
  home: () => {
    scene.set({ sky: 0.62, height: 330, lights: 0.45, marker: false, camera: 'wide' });
    app.notice = '';
  },
  create: () => {
    scene.set({ sky: 0.4, height: 330, lights: 0.4, marker: false, camera: 'wide' });
    $<HTMLInputElement>('#nameA')?.focus();
    app.error = '';
  },
  invite: () => {
    scene.set({ sky: 0.5, lights: 0.6, cascade: true, marker: false });
    requestAnimationFrame(() => setTimeout(() => $('.lock')?.classList.add('closed'), reduceMotion.matches ? 0 : 250));
  },
  enterKey: () => {
    scene.set({ sky: 0.45, marker: false });
    $<HTMLInputElement>('#key')?.focus();
    app.notice = '';
  },
  join: () => scene.set({ sky: 0.5, lights: 0.5, marker: false }),
  lobby: () => {
    const r = app.state?.round;
    const pts = r ? (r.final ? r.final.scores[app.state!.who] : sum(r.mine)) : 0;
    const m = heightFor(pts);
    scene.set({ sky: 0.35 + 0.5 * (m / 330), height: m, lights: 0.15 + 0.6 * (m / 330), marker: m > 0, camera: 'wide' });
    if (r && r.phase !== 'done') startPolling();
    app.notice = '';
    app.bumpOpen = -1;
  },
  answer: () => {
    const i = app.answerIndex;
    scene.set({ sky: 0.12 + 0.04 * i, height: 0, lights: 0.1 + 0.04 * i, marker: false, camera: 'wide' });
    $<HTMLInputElement>('#ans')?.focus();
    app.error = '';
  },
  guess: () => {
    const r = app.state!.round!;
    const g = app.guessUi!;
    const m = heightFor(sum(r.mine));
    if (g.phase === 'ask') {
      scene.set({ sky: m / 330, height: m, marker: true, animate: false, partner: null, camera: 'tower' });
      $<HTMLInputElement>('#g')?.focus();
      startTimer();
    }
    if (g.phase === 'reveal') $<HTMLElement>('#next-q')?.focus({ preventScroll: true });
  },
  results: () => {
    const s = app.state!;
    const r = s.round!;
    const m = heightFor(r.final ? r.final.scores[s.who] : sum(r.mine));
    const partner = r.final ? heightFor(r.final.scores[s.who === 0 ? 1 : 0]) : null;
    scene.set({ sky: m / 330, height: 0, marker: true, animate: false, partner: null, camera: 'tower' });
    requestAnimationFrame(() =>
      setTimeout(
        () => scene.set({ height: m, lights: m >= 330 ? 1 : 0.1 + 0.85 * (m / 330), cascade: true, partner, partnerName: them() }),
        reduceMotion.matches ? 0 : 200,
      ),
    );
    if (!r.final) startPolling();
  },
  forget: () => scene.set({ sky: 0.8, lights: 0.1, marker: false }),
  map: () => {
    scene.set({ sky: 0.5, lights: 0.5, marker: false, camera: 'wide' });
    if (!app.map.error) $<HTMLInputElement>('.map-form input')?.focus({ preventScroll: true });
  },
};

// ---------- timer ----------

let timer = 0;
let deadline = 0;

function startTimer() {
  stopTimer();
  deadline = performance.now() + GUESS_SECONDS * 1000;
  let warned = false;
  const tick = () => {
    const left = Math.max(0, deadline - performance.now());
    const secs = Math.ceil(left / 1000);
    const fuse = $<HTMLElement>('#fuse');
    const clock = $<HTMLElement>('#clock');
    if (fuse) fuse.style.transform = `scaleX(${left / (GUESS_SECONDS * 1000)})`;
    if (clock) {
      clock.innerHTML = `${secs}&#8202;s`;
      clock.classList.toggle('low', secs <= 5);
    }
    if (!warned && secs <= 10) {
      warned = true;
      announce('10 seconds left');
    }
    if (left <= 0) {
      stopTimer();
      submitGuess($<HTMLInputElement>('#g')?.value ?? '');
      return;
    }
    timer = requestAnimationFrame(tick);
  };
  timer = requestAnimationFrame(tick);
}

function stopTimer() {
  if (timer) cancelAnimationFrame(timer);
  timer = 0;
}

// ---------- flow ----------

async function createCouple(a: string, b: string) {
  app.busy = true;
  show('create');
  try {
    const s = await api.create(a, b);
    app.state = s;
    app.linked = { key: s.key, who: 0, names: s.names, shared: false };
    device.remember(app.linked);
    app.busy = false;
    show('invite');
  } catch (e) {
    app.busy = false;
    app.error = e instanceof Error ? e.message : 'Linking failed. Try again.';
    show('create');
    $<HTMLInputElement>('#nameA')!.value = a;
    $<HTMLInputElement>('#nameB')!.value = b;
  }
}

async function startRound() {
  const l = app.linked!;
  const s = app.state;
  if (s && !s.round && !app.map.skipped && s.map && filledCount(s.map, s.who) === 0) {
    app.map = { first: true, skipped: false, busy: false, error: '' };
    show('map');
    return;
  }
  try {
    app.state = await api.round(l.key, l.who);
    if (app.state.round?.phase === 'answer') beginAnswering();
    else show('lobby');
  } catch (e) {
    app.notice = e instanceof Error ? e.message : 'Couldn’t start the round.';
    show('lobby');
  }
}

function beginAnswering() {
  const r = app.state!.round!;
  if (r.phase !== 'answer') return show('lobby');
  const saved = drafts.get(r.id, app.state!.who);
  app.answers = r.questions.map((_, i) => saved[i] ?? '');
  const savedWhys = drafts.get(`${r.id}:why`, app.state!.who);
  app.whys = r.questions.map((_, i) => savedWhys[i] ?? '');
  const firstEmpty = app.answers.findIndex((a) => !a.trim());
  app.answerIndex = firstEmpty === -1 ? ROUND_SIZE - 1 : firstEmpty;
  show('answer');
}

async function lockAnswers() {
  const s = app.state!;
  const r = s.round!;
  app.busy = true;
  show('answer');
  try {
    app.state = await api.answers(app.linked!.key, s.who, r.id, app.answers.map((a) => a.trim()), app.whys.map((a) => (a ?? '').trim()));
    drafts.clear(r.id, s.who);
    drafts.clear(`${r.id}:why`, s.who);
    app.busy = false;
    show('lobby');
    scene.set({ lights: 0.45, cascade: true });
  } catch (e) {
    app.busy = false;
    app.error = e instanceof Error ? e.message : 'Locking failed. Try again.';
    show('answer');
  }
}

function beginGuessing() {
  const r = app.state!.round!;
  if (r.phase !== 'guess') return show('lobby');
  app.guessUi = { i: r.mine.length, phase: 'ask', guess: '' };
  show('guess');
}

async function submitGuess(raw: string, self?: TierKey) {
  const g = app.guessUi;
  const s = app.state!;
  if (!g) return;
  if (!self && g.phase !== 'ask') return;
  if (self && g.phase !== 'selfscore') return;
  stopTimer();
  if (!self) g.guess = raw.replace(/\s+/g, ' ').trim().slice(0, LIMITS.answer);
  g.phase = 'judging';
  g.error = undefined;
  if (!self) show('guess');
  try {
    const res = await api.guess(app.linked!.key, s.who, s.round!.id, g.i, g.guess, self);
    app.state = res.state;
    g.result = res.result;
    reveal();
  } catch (e) {
    if (e instanceof ApiError && e.extra.capped) {
      g.phase = 'selfscore';
      g.capAnswer = e.extra.answer;
      g.capMessage = e.message;
      show('guess');
      return;
    }
    if (e instanceof ApiError && e.status === 409) {
      await loadLobby();
      return;
    }
    g.phase = 'ask';
    g.error = e instanceof Error ? e.message : 'Scoring failed. Try again.';
    show('guess');
    stopTimer();
    const clock = $('#clock');
    if (clock) clock.textContent = '';
    $('.fuse')?.remove();
  }
}

function reveal() {
  const g = app.guessUi!;
  const r = app.state!.round!;
  g.phase = 'reveal';
  show('guess');
  const flip = $('#flip');
  if (flip && !reduceMotion.matches) {
    flip.classList.remove('turned');
    requestAnimationFrame(() => requestAnimationFrame(() => flip.classList.add('turned')));
  }
  const m = heightFor(sum(r.mine));
  const res = g.result!;
  setTimeout(
    () => scene.set({ height: m, sky: m / 330, lights: 0.1 + 0.85 * (m / 330), cascade: true, dimOne: res.tier === 'zut' }),
    reduceMotion.matches ? 0 : 450,
  );
  announce(`${them()} said ${res.answer}. ${TIERS[res.tier].name}, plus ${res.points}. ${res.note}`);
}

async function saveMap(form: HTMLFormElement) {
  const first = app.map.first;
  app.map.busy = true;
  app.map.error = '';
  const btn = form.querySelector<HTMLButtonElement>('button[type=submit]');
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Saving…';
  }
  try {
    app.state = await api.map(app.linked!.key, app.state!.who, readMapForm(form));
    app.map = { first: false, skipped: app.map.skipped, busy: false, error: '' };
    if (first) {
      app.map.skipped = true;
      await startRound();
    } else {
      app.notice = 'Saved. The judge will use it from your next guess.';
      show('lobby');
    }
  } catch (e) {
    app.map.busy = false;
    app.map.error = e instanceof Error ? e.message : 'Couldn’t save. Try again.';
    show('map');
  }
}

function nextGuess() {
  const r = app.state!.round!;
  if (r.mine.length >= ROUND_SIZE) {
    show('results');
    return;
  }
  app.guessUi = { i: r.mine.length, phase: 'ask', guess: '' };
  show('guess');
}

async function shareOrCopy(data: { title?: string; text: string; url?: string }, statusId: string, copied: string) {
  const status = $(`#${statusId}`);
  const full = data.url ? `${data.text}\n${data.url}` : data.text;
  if (navigator.share) {
    try {
      await navigator.share(data);
      return;
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return;
    }
  }
  try {
    await navigator.clipboard.writeText(full);
    if (status) status.textContent = copied;
  } catch {
    if (status) status.textContent = full;
  }
}

// ---------- events ----------

async function onClick(e: MouseEvent) {
  const el = (e.target as Element).closest<HTMLElement>('[data-act]');
  if (!el) return;
  const act = el.dataset.act;
  const s = app.state;
  switch (act) {
    case 'home':
      if (app.screen === 'guess' && (app.guessUi?.phase === 'ask' || app.guessUi?.phase === 'judging')) return; // the clock is running
      app.linked = device.current();
      show('home');
      break;
    case 'create':
      show('create');
      break;
    case 'enterKey':
      show('enterKey');
      break;
    case 'continue':
    case 'lobby':
      await loadLobby();
      break;
    case 'sendLink':
      shareOrCopy(
        { title: 'Parisillion', text: `${me()} linked up with you on Parisillion. How well do we really know each other?`, url: linkFor(s!.key) },
        app.screen === 'invite' ? 'link-status' : 'key-status',
        `Link copied. Send it to ${them()}.`,
      );
      break;
    case 'sharedHere':
      device.update(app.linked!.key, { shared: true });
      app.linked = { ...app.linked!, shared: true };
      await loadLobby();
      break;
    case 'iam': {
      const j = app.joining!;
      const who = el.dataset.who === '1' ? 1 : 0;
      app.linked = { key: j.key, who, names: j.names, shared: el.dataset.shared === '1' };
      device.remember(app.linked);
      await loadLobby();
      break;
    }
    case 'switch': {
      const l = app.linked!;
      app.linked = { ...l, who: l.who === 0 ? 1 : 0, shared: true };
      device.update(l.key, { who: app.linked.who, shared: true });
      await loadLobby();
      announce(`Now playing as ${app.state?.names[app.linked.who]}`);
      break;
    }
    case 'newRound':
      await startRound();
      break;
    case 'answer':
      beginAnswering();
      break;
    case 'prevAnswer':
      app.answers[app.answerIndex] = $<HTMLInputElement>('#ans')?.value ?? '';
      app.whys[app.answerIndex] = $<HTMLInputElement>('#why')?.value ?? '';
      app.answerIndex = Math.max(0, app.answerIndex - 1);
      show('answer');
      break;
    case 'guess':
      beginGuessing();
      break;
    case 'nextGuess':
      nextGuess();
      break;
    case 'self':
      submitGuess(app.guessUi?.guess ?? '', el.dataset.tier as TierKey);
      break;
    case 'results':
      show('results');
      break;
    case 'copyKey':
      try {
        await navigator.clipboard.writeText(formatKey(s!.key));
        $('#key-status')!.textContent = 'Key copied.';
      } catch {
        $('#key-status')!.textContent = formatKey(s!.key);
      }
      break;
    case 'shareResult': {
      const r = s!.round!;
      const f = r.final!;
      const line = (w: 0 | 1) => `${s!.names[w]} ${heightFor(f.scores[w])} m ${f.guesses[w].map((g) => TIERS[g.tier].heart).join('')}`;
      shareOrCopy(
        { text: `Parisillion, round ${r.n}: how high we climbed guessing each other.\n${line(0)}\n${line(1)}`, url: location.origin },
        'share-status',
        'Result copied.',
      );
      break;
    }
    case 'askForget':
      show('forget');
      break;
    case 'map':
      app.map = { first: false, skipped: app.map.skipped, busy: false, error: '' };
      show('map');
      break;
    case 'mapSkip':
      app.map.skipped = true;
      await startRound();
      break;
    case 'bumpOpen':
      app.bumpOpen = Number(el.dataset.i);
      show('results');
      break;
    case 'bump':
      try {
        app.state = await api.bump(app.linked!.key, s!.who, s!.round!.id, Number(el.dataset.i), el.dataset.tier as TierKey);
        app.bumpOpen = -1;
        show('results');
        announce(`Raised to ${TIERS[el.dataset.tier as TierKey].name}.`);
      } catch (err) {
        app.bumpOpen = -1;
        show('results');
        const st = $('#share-status');
        if (st) st.textContent = err instanceof Error ? err.message : 'Couldn’t change that score.';
      }
      break;
    case 'doForget':
      try {
        await api.forget(app.linked!.key, app.linked!.who);
      } catch (err) {
        if (!(err instanceof ApiError && err.status === 404)) {
          app.notice = err instanceof Error ? err.message : 'Couldn’t delete. Try again.';
          show('lobby');
          return;
        }
      }
      device.forget(app.linked!.key);
      app.state = null;
      app.linked = device.current();
      app.notice = 'Forgotten. Everything about that couple has been deleted.';
      show('home');
      break;
  }
}

function onSubmit(e: SubmitEvent) {
  const form = e.target as HTMLFormElement;
  const kind = form.dataset.form;
  if (!kind) return;
  e.preventDefault();
  if (kind === 'create') {
    const a = $<HTMLInputElement>('#nameA')!.value.trim();
    const b = $<HTMLInputElement>('#nameB')!.value.trim();
    const err = $('.error', form)!;
    if (!a || !b) {
      err.textContent = !a ? 'Add your name.' : 'Add your person’s name.';
      $<HTMLInputElement>(!a ? '#nameA' : '#nameB')?.focus();
      return;
    }
    if (a.toLowerCase() === b.toLowerCase()) {
      err.textContent = 'Use two different names so you can tell who said what.';
      return;
    }
    createCouple(a, b);
  }
  if (kind === 'key') {
    const v = $<HTMLInputElement>('#key')!.value;
    if (v.replace(/[^a-z0-9]/gi, '').length !== 8) {
      $('.error', form)!.textContent = 'A couple key has eight letters and numbers.';
      return;
    }
    openKey(v);
  }
  if (kind === 'answer') {
    if (app.busy) return;
    const v = $<HTMLInputElement>('#ans')!.value.trim();
    if (!v) {
      app.error = 'Answer this one to go on. A few words is plenty.';
      $('.error', form)!.textContent = app.error;
      $<HTMLInputElement>('#ans')?.focus();
      return;
    }
    app.answers[app.answerIndex] = v;
    app.whys[app.answerIndex] = $<HTMLInputElement>('#why')?.value.trim() ?? '';
    drafts.set(app.state!.round!.id, app.state!.who, app.answers);
    drafts.set(`${app.state!.round!.id}:why`, app.state!.who, app.whys);
    if (app.answerIndex < ROUND_SIZE - 1) {
      app.answerIndex += 1;
      show('answer');
    } else lockAnswers();
  }
  if (kind === 'map') {
    if (app.map.busy) return;
    saveMap(form);
  }
  if (kind === 'guess') {
    const g = app.guessUi!;
    if (g.error) g.phase = 'ask';
    submitGuess($<HTMLInputElement>('#g')?.value ?? '');
  }
}

function onInput(e: Event) {
  const t = e.target as HTMLInputElement;
  if (t.id === 'ans' && app.state?.round) {
    app.answers[app.answerIndex] = t.value;
    drafts.set(app.state.round.id, app.state.who, app.answers);
  }
  if (t.id === 'why' && app.state?.round) {
    app.whys[app.answerIndex] = t.value;
    drafts.set(`${app.state.round.id}:why`, app.state.who, app.whys);
  }
}

boot();
