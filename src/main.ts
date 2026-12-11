import '@fontsource-variable/bodoni-moda/opsz.css';
import '@fontsource-variable/bodoni-moda/opsz-italic.css';
import '@fontsource-variable/sofia-sans/wght.css';
import '@fontsource-variable/sofia-sans-condensed/wght.css';
import './style.css';

import { ApiError, judge, sealAnswers, type JudgeResult } from './api';
import { loveLockSvg, miniTowerSvg, roofsSvg, setCityLights, setMiniHeight, setTowerHeight, starsSvg, towerSvg, twinkle } from './art';
import { pickQuestions, QUESTIONS, swapQuestion } from './questions';
import {
  GUESS_SECONDS,
  heightFor,
  levelFor,
  LIMITS,
  MAX_POINTS,
  readPublic,
  ROUND_SIZE,
  TIER_ORDER,
  TIERS,
  type TierKey,
} from './shared/game';

// ---------- state ----------

interface Answering {
  a: string; // answers now
  b: string; // guesses later
  ids: number[];
  answers: string[];
  i: number;
}

interface Result extends JudgeResult {
  guess: string;
}

interface Playing {
  token: string;
  a: string;
  b: string;
  q: string[];
  i: number;
  results: Result[];
  phase: 'ask' | 'judging' | 'reveal' | 'selfscore';
  guess: string;
  answer?: string;
  error?: string;
  capMessage?: string;
  fromLink: boolean;
}

type Screen = 'home' | 'setup' | 'answer' | 'locked' | 'intro' | 'guess' | 'results';

const app = {
  screen: 'home' as Screen,
  names: { a: '', b: '' },
  answering: null as Answering | null,
  token: '',
  playing: null as Playing | null,
  notice: '',
  busy: false,
};

const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');

// ---------- helpers ----------

const $ = <T extends Element = HTMLElement>(sel: string, root: ParentNode = document) => root.querySelector<T>(sel);

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

function arrondissement(n: number): string {
  return `${n}<sup>${n === 1 ? 'er' : 'e'}</sup>&#8202;Arr<sup>t</sup>`;
}

function total(results: Result[]): number {
  return results.reduce((s, r) => s + r.points, 0);
}

function linkFor(token: string): string {
  return `${location.origin}/#g=${token}`;
}

// ---------- sky ----------

// An evening that deepens as you climb: early evening, blue hour, night.
const SKY = [
  { p: 0, top: [70, 89, 138], mid: [146, 126, 152], low: [238, 172, 124] },
  { p: 0.5, top: [40, 54, 104], mid: [94, 86, 138], low: [212, 136, 110] },
  { p: 1, top: [13, 19, 46], mid: [36, 40, 84], low: [112, 76, 98] },
];

function setSky(p: number) {
  p = Math.max(0, Math.min(1, p));
  const k = p <= 0.5 ? 0 : 1;
  const a = SKY[k];
  const b = SKY[k + 1];
  const t = (p - a.p) / (b.p - a.p);
  const mix = (x: number[], y: number[]) => `rgb(${x.map((v, i) => Math.round(v + (y[i] - v) * t)).join(' ')})`;
  const root = document.documentElement.style;
  root.setProperty('--sky-top', mix(a.top, b.top));
  root.setProperty('--sky-mid', mix(a.mid, b.mid));
  root.setProperty('--sky-low', mix(a.low, b.low));
  root.setProperty('--dusk', p.toFixed(3));
}

// The city's windows follow the climb; a slow twinkle keeps idle screens alive.
let twinkler = 0;
function ambient(on: boolean) {
  clearInterval(twinkler);
  twinkler = 0;
  if (on && !reduceMotion.matches) twinkler = window.setInterval(twinkle, 1700);
}

function cityFor(m: number) {
  return 0.1 + 0.85 * (m / 330);
}

// ---------- shell ----------

function boot() {
  document.body.innerHTML = `
    <div class="sky" aria-hidden="true"></div>
    <div class="stars" aria-hidden="true">${starsSvg()}</div>
    <div class="haze" aria-hidden="true"></div>
    <div class="stage" aria-hidden="false">${towerSvg({ id: 'big' })}</div>
    <div class="roofs" aria-hidden="true">${roofsSvg()}</div>
    <div class="grain" aria-hidden="true"></div>
    <div class="shell">
      <header class="top">
        <button class="wordmark" type="button" data-act="home" aria-label="Parisillion, back to the start">Parisillion</button>
        <ol class="dots" aria-label="Progress"></ol>
        <div class="alti" aria-label="Height climbed">${miniTowerSvg('mini')}<span class="alti-m">0&#8202;m</span></div>
      </header>
      <main id="screen" tabindex="-1"></main>
      <p class="credit">A project by Shreyas Naik</p>
    </div>
    <p class="sr-only" aria-live="polite" id="live"></p>`;
  document.addEventListener('click', onClick);
  document.addEventListener('submit', onSubmit);
  document.addEventListener('keydown', onKey);

  const token = new URLSearchParams(location.hash.slice(1)).get('g');
  if (token) {
    const g = readPublic(token);
    if (g) {
      startPlaying(token, g.a, g.b, g.q, true);
      return;
    }
    history.replaceState(null, '', location.pathname);
    app.notice = 'That game link is broken. Ask for a new one.';
  }
  show('home');
}

function announce(text: string) {
  const live = $('#live');
  if (live) live.textContent = text;
}

function setDots(states: ('done' | 'now' | 'todo' | TierKey)[]) {
  const ol = $('.dots')!;
  ol.innerHTML = states
    .map((s, i) => {
      const label = s === 'now' ? 'current' : s === 'todo' ? 'to do' : s === 'done' ? 'answered' : TIERS[s as TierKey].name;
      return `<li class="dot dot-${s}"><span class="sr-only">Question ${i + 1}: ${label}</span></li>`;
    })
    .join('');
}

function setHeight(m: number, animate = true) {
  setTowerHeight(document, m, animate && !reduceMotion.matches);
  setMiniHeight(document, m);
  const label = $('.alti-m');
  if (label) label.innerHTML = `${m}&#8202;m`;
}

function show(screen: Screen) {
  stopTimer();
  ambient(screen === 'home' || screen === 'results' || screen === 'locked' || screen === 'intro');
  app.screen = screen;
  document.body.dataset.screen = screen;
  document.body.dataset.phase = screen === 'guess' ? app.playing?.phase ?? '' : '';
  const main = $('#screen')!;
  main.innerHTML = render[screen]();
  after[screen]?.();
  window.scrollTo({ top: 0 });
}

// ---------- screens ----------

const render: Record<Screen, () => string> = {
  home: () => `
    <section class="screen home">
      <div class="home-hero">
        <h1 class="title">Parisillion</h1>
        <p class="lede">How well do you know your person? Guess what they’d say, and climb the Eiffel Tower.</p>
        ${app.notice ? `<p class="notice" role="alert">${esc(app.notice)}</p>` : ''}
        <div class="actions"><button class="btn primary" type="button" data-act="start">Start a game</button></div>
      </div>
      <div class="how">
        <h2 class="sr-only">How it works</h2>
        <ol class="how-steps">
          <li>You answer seven questions about yourself.</li>
          <li>Lock your answers, then pass the phone or send a link.</li>
          <li>Your person guesses, 30 seconds a question. The closer they get, the higher they climb.</li>
        </ol>
        <p class="how-fine">Answers travel locked inside the link. To score a guess, the answer and the guess are sent to an AI model. Nothing is stored.</p>
      </div>
    </section>`,

  setup: () => `
    <section class="screen setup">
      <h2>Who’s playing?</h2>
      <form class="form" data-form="names" novalidate>
        <label class="label" for="nameA">Your name</label>
        <input class="input" id="nameA" name="a" maxlength="${LIMITS.name}" autocomplete="given-name" value="${esc(app.names.a)}" required>
        <label class="label" for="nameB">Your person’s name</label>
        <input class="input" id="nameB" name="b" maxlength="${LIMITS.name}" autocomplete="off" value="${esc(app.names.b)}" required>
        <p class="hint">You answer first. They guess after.</p>
        <p class="error" id="setup-error" role="alert"></p>
        <div class="actions">
          <button class="btn primary" type="submit">Start answering</button>
          <button class="btn quiet" type="button" data-act="home">Back</button>
        </div>
      </form>
    </section>`,

  answer: () => {
    const s = app.answering!;
    const last = s.i === ROUND_SIZE - 1;
    return `
    <section class="screen answer">
      <p class="kicker">Answer as yourself. ${esc(s.b)} will guess.</p>
      <div class="plaque" id="plaque">
        <div class="plaque-top"><span class="arr">${arrondissement(s.i + 1)}</span><span class="count">${s.i + 1} of ${ROUND_SIZE}</span></div>
        <p class="q" id="q-text">${esc(QUESTIONS[s.ids[s.i]])}</p>
      </div>
      <form class="field" data-form="answer" novalidate>
        <label class="sr-only" for="ans">Your answer</label>
        <input class="input" id="ans" maxlength="${LIMITS.answer}" placeholder="A few words" autocomplete="off" enterkeyhint="${last ? 'done' : 'next'}" value="${esc(s.answers[s.i] ?? '')}">
        <button class="icon-btn" type="button" data-act="swap" aria-label="Ask a different question" title="Different question">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9a8 8 0 0 1 14-3.3M20 4v5h-5M20 15a8 8 0 0 1-14 3.3M4 20v-5h5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>
        </button>
        <p class="error" id="answer-error" role="alert"></p>
        <div class="actions split">
          ${s.i > 0 ? '<button class="btn quiet" type="button" data-act="prev">Back</button>' : '<span></span>'}
          <button class="btn primary" type="submit" ${app.busy ? 'aria-busy="true" disabled' : ''}>${last ? (app.busy ? 'Locking…' : 'Lock my answers') : 'Next'}</button>
        </div>
      </form>
    </section>`;
  },

  locked: () => {
    const s = app.answering!;
    const share = 'share' in navigator;
    return `
    <section class="screen locked">
      <div class="lock-wrap">${loveLockSvg(s.a, s.b, false)}</div>
      <h2>Answers locked</h2>
      <p class="body">${esc(s.b)} gets 30 seconds to guess each one. Keep your face neutral.</p>
      <div class="actions stack">
        <button class="btn primary" type="button" data-act="pass">Pass the phone to ${esc(s.b)}</button>
        <button class="btn secondary" type="button" data-act="send">${share ? `Send ${esc(s.b)} a link` : 'Copy link'}</button>
      </div>
      <p class="hint" id="link-status" role="status"></p>
    </section>`;
  },

  intro: () => {
    const p = app.playing!;
    return `
    <section class="screen intro">
      <div class="lock-wrap small">${loveLockSvg(p.a, p.b, true)}</div>
      <h2>${esc(p.a)} locked seven answers for you, ${esc(p.b)}</h2>
      <p class="body">Guess what ${esc(p.a)} said. You get 30 seconds for each question. The closer you get, the higher you climb.</p>
      <div class="actions"><button class="btn primary" type="button" data-act="go">Start climbing</button></div>
    </section>`;
  },

  guess: () => {
    const p = app.playing!;
    const r = p.results[p.i];
    const last = p.i === ROUND_SIZE - 1;
    const revealed = p.phase === 'reveal' || p.phase === 'selfscore';
    const tier = r ? TIERS[r.tier] : null;
    return `
    <section class="screen guess">
      <div class="flip${revealed ? ' turned' : ''}" id="flip">
        <div class="plaque face front" ${revealed ? 'aria-hidden="true"' : ''}>
          <div class="plaque-top"><span class="arr">${arrondissement(p.i + 1)}</span><span class="clock" id="clock" aria-hidden="true">${GUESS_SECONDS}&#8202;s</span></div>
          <p class="q">${esc(p.q[p.i])}</p>
          <div class="fuse" aria-hidden="true"><i id="fuse"></i></div>
        </div>
        <div class="plaque face back" ${revealed ? '' : 'aria-hidden="true"'}>
          ${
            revealed
              ? `<p class="said">${esc(p.a)} said</p>
                 <p class="answer-text">${esc(r?.answer ?? p.answer ?? '')}</p>
                 <p class="yours">You guessed <span>${p.guess ? esc(p.guess) : 'nothing'}</span></p>
                 ${
                   tier
                     ? `<div class="verdict tier-${tier.key}">
                         <p class="tier-name">${tier.name}</p>
                         <p class="tier-points">+${tier.points}</p>
                       </div>
                       ${r!.note ? `<p class="note">${esc(r!.note)}</p>` : ''}`
                     : ''
                 }`
              : ''
          }
        </div>
      </div>
      ${
        p.phase === 'ask' || p.phase === 'judging'
          ? `<form class="field" data-form="guess" novalidate>
              <label class="sr-only" for="g">Your guess</label>
              <input class="input" id="g" maxlength="${LIMITS.answer}" placeholder="What did ${esc(p.a)} say?" autocomplete="off" enterkeyhint="send" value="${esc(p.guess)}" ${p.phase === 'judging' ? 'readonly' : ''}>
              <p class="error" role="alert">${p.error ? esc(p.error) : ''}</p>
              <div class="actions">
                <button class="btn primary" type="submit" ${p.phase === 'judging' ? 'aria-busy="true" disabled' : ''}>${
                  p.phase === 'judging' ? '<span class="dots-loading" aria-hidden="true"><i></i><i></i><i></i></span><span class="sr-only">Scoring</span>' : p.error ? 'Try again' : 'Guess'
                }</button>
              </div>
            </form>`
          : ''
      }
      ${
        p.phase === 'selfscore'
          ? `<div class="selfscore">
              <p class="body">${esc(p.capMessage || 'Scoring is offline.')} Score this one together:</p>
              <div class="tier-pick">${TIER_ORDER.filter((k) => k !== 'zut')
                .map((k) => `<button class="btn secondary small" type="button" data-act="self" data-tier="${k}">${TIERS[k].meaning}</button>`)
                .join('')}</div>
            </div>`
          : ''
      }
      ${
        p.phase === 'reveal'
          ? `<div class="actions"><button class="btn primary" type="button" data-act="next-q" id="next-q">${last ? 'See how high you climbed' : 'Next question'}</button></div>`
          : ''
      }
    </section>`;
  },

  results: () => {
    const p = app.playing!;
    const pts = total(p.results);
    const m = heightFor(pts);
    const hearts = p.results.map((r) => TIERS[r.tier].heart).join('');
    return `
    <section class="screen results">
      <p class="kicker">${esc(p.b)} guessing ${esc(p.a)}</p>
      <h2 class="climbed" tabindex="-1"><span class="climbed-m">${m}<span class="climbed-unit">m</span></span> <span class="climbed-of">up the tower</span></h2>
      <p class="level">${levelFor(m)}. ${pts} of ${MAX_POINTS} points.</p>
      <p class="hearts" aria-label="${p.results.map((r) => TIERS[r.tier].name).join(', ')}">${hearts}</p>
      <div class="actions stack">
        <button class="btn primary" type="button" data-act="share-result">Share result</button>
        <button class="btn secondary" type="button" data-act="switch">${esc(p.a)}’s turn to guess</button>
      </div>
      <p class="hint" id="share-status" role="status"></p>
      <ol class="recap">
        ${p.results
          .map(
            (r, i) => `<li class="recap-item">
              <p class="recap-q"><span class="arr">${arrondissement(i + 1)}</span> ${esc(p.q[i])}</p>
              <dl>
                <div><dt>${esc(p.a)}</dt><dd>${esc(r.answer)}</dd></div>
                <div><dt>${esc(p.b)}</dt><dd>${r.guess ? esc(r.guess) : '<em>no guess</em>'}</dd></div>
              </dl>
              <p class="recap-tier tier-${r.tier}"><span class="chip"></span>${TIERS[r.tier].name} <b>+${r.points}</b></p>
            </li>`,
          )
          .join('')}
      </ol>
      <div class="actions"><button class="btn quiet" type="button" data-act="new">New game</button></div>
    </section>`;
  },
};

const after: Partial<Record<Screen, () => void>> = {
  home: () => {
    setDots([]);
    setSky(0.62);
    setHeight(330, false);
    setCityLights(0.55);
    app.notice = '';
  },
  setup: () => {
    setDots([]);
    setSky(0.3);
    setHeight(330, false);
    setCityLights(0.2);
    $<HTMLInputElement>(app.names.a ? '#nameB' : '#nameA')?.focus();
  },
  answer: () => {
    const s = app.answering!;
    setDots(s.ids.map((_, i) => (i === s.i ? 'now' : s.answers[i]?.trim() ? 'done' : 'todo')));
    setSky(0.16 + 0.04 * s.i);
    setCityLights(0.12 + 0.03 * s.i);
    const input = $<HTMLInputElement>('#ans');
    input?.focus();
  },
  locked: () => {
    setDots([]);
    setSky(0.42);
    setCityLights(0.4, true);
    requestAnimationFrame(() => setTimeout(() => $('.lock')?.classList.add('closed'), reduceMotion.matches ? 0 : 250));
    $<HTMLElement>('[data-act="pass"]')?.focus();
  },
  intro: () => {
    setDots([]);
    setSky(0);
    // The guesser starts in the dark: the tower's lights drain away, to be won back.
    setHeight(0, true);
    setCityLights(cityFor(0));
    $<HTMLElement>('[data-act="go"]')?.focus();
  },
  guess: () => {
    const p = app.playing!;
    setDots(p.q.map((_, i) => (i < p.results.length ? p.results[i].tier : i === p.i && p.phase !== 'reveal' ? 'now' : 'todo')));
    const m = heightFor(total(p.results));
    setSky(m / 330);
    if (p.phase === 'ask') {
      $<HTMLInputElement>('#g')?.focus();
      startTimer();
    }
    if (p.phase === 'reveal') $<HTMLElement>('#next-q')?.focus({ preventScroll: true });
  },
  results: () => {
    const p = app.playing!;
    setDots(p.results.map((r) => r.tier));
    const m = heightFor(total(p.results));
    setSky(m / 330);
    setHeight(0, false);
    setCityLights(0.05);
    requestAnimationFrame(() =>
      setTimeout(() => {
        setHeight(m);
        setCityLights(m >= 330 ? 1 : cityFor(m), true);
      }, reduceMotion.matches ? 0 : 200),
    );
    if (p.fromLink) history.replaceState(null, '', location.pathname);
    $<HTMLElement>('.climbed')?.focus?.();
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
      const input = $<HTMLInputElement>('#g');
      submitGuess(input?.value ?? '');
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

function startAnswering(a: string, b: string) {
  app.names = { a, b };
  app.answering = { a, b, ids: pickQuestions(ROUND_SIZE), answers: Array(ROUND_SIZE).fill(''), i: 0 };
  show('answer');
}

function startPlaying(token: string, a: string, b: string, q: string[], fromLink: boolean) {
  app.playing = { token, a, b, q, i: 0, results: [], phase: 'ask', guess: '', fromLink };
  show('intro');
}

async function lockAnswers() {
  const s = app.answering!;
  app.busy = true;
  show('answer');
  try {
    const { token } = await sealAnswers(
      s.a,
      s.b,
      s.ids.map((id) => QUESTIONS[id]),
      s.answers.map((x) => x.trim()),
    );
    app.token = token;
    app.busy = false;
    show('locked');
  } catch (e) {
    app.busy = false;
    show('answer');
    const err = $('#answer-error');
    if (err) err.textContent = e instanceof Error ? e.message : 'Locking failed. Try again.';
  }
}

async function submitGuess(raw: string) {
  const p = app.playing;
  if (!p || p.phase !== 'ask') return;
  stopTimer();
  p.guess = raw.replace(/\s+/g, ' ').trim().slice(0, LIMITS.answer);
  p.phase = 'judging';
  p.error = undefined;
  show('guess');
  try {
    const r = await judge(p.token, p.i, p.guess);
    p.results[p.i] = { ...r, guess: p.guess };
    reveal();
  } catch (e) {
    if (e instanceof ApiError && e.kind === 'capped') {
      p.phase = 'selfscore';
      p.answer = e.answer;
      p.capMessage = e.message;
      show('guess');
      return;
    }
    p.phase = 'ask';
    p.error = e instanceof Error ? e.message : 'Scoring failed. Try again.';
    show('guess');
    stopTimer(); // no clock while retrying
    const clock = $('#clock');
    if (clock) clock.textContent = '';
    $('.fuse')?.remove();
  }
}

function reveal() {
  const p = app.playing!;
  p.phase = 'reveal';
  const r = p.results[p.i];
  show('guess');
  const flip = $('#flip');
  if (flip && !reduceMotion.matches) {
    flip.classList.remove('turned');
    requestAnimationFrame(() => requestAnimationFrame(() => flip.classList.add('turned')));
  }
  const m = heightFor(total(p.results));
  setTimeout(() => {
    setHeight(m);
    setSky(m / 330);
    // A good guess switches on a cascade of windows; a blank one turns a light off.
    setCityLights(cityFor(m), true, r.tier === 'zut' ? 1 : 0);
  }, reduceMotion.matches ? 0 : 450);
  announce(`${p.a} said ${r.answer}. ${TIERS[r.tier].name}, plus ${r.points}. ${r.note}`);
}

function nextQuestion() {
  const p = app.playing!;
  if (p.i >= ROUND_SIZE - 1) {
    show('results');
    return;
  }
  p.i += 1;
  p.phase = 'ask';
  p.guess = '';
  p.answer = undefined;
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

function onClick(e: MouseEvent) {
  const el = (e.target as Element).closest<HTMLElement>('[data-act]');
  if (!el) return;
  const act = el.dataset.act;
  switch (act) {
    case 'home':
      if (app.screen === 'guess' || app.screen === 'answer') {
        if (!confirm('Leave this game? Progress will be lost.')) return;
      }
      history.replaceState(null, '', location.pathname);
      show('home');
      break;
    case 'start':
      show('setup');
      break;
    case 'swap': {
      const s = app.answering!;
      s.ids = swapQuestion(s.ids, s.i);
      s.answers[s.i] = '';
      const q = $('#q-text');
      if (q) q.textContent = QUESTIONS[s.ids[s.i]];
      const input = $<HTMLInputElement>('#ans');
      if (input) {
        input.value = '';
        input.focus();
      }
      $('#plaque')?.animate?.(
        [{ transform: 'rotateX(0)' }, { transform: 'rotateX(90deg)' }, { transform: 'rotateX(0)' }],
        { duration: reduceMotion.matches ? 0 : 420, easing: 'ease-in-out' },
      );
      announce('New question: ' + QUESTIONS[s.ids[s.i]]);
      break;
    }
    case 'prev': {
      const s = app.answering!;
      s.answers[s.i] = $<HTMLInputElement>('#ans')?.value ?? '';
      s.i = Math.max(0, s.i - 1);
      show('answer');
      break;
    }
    case 'pass': {
      const s = app.answering!;
      startPlaying(app.token, s.a, s.b, s.ids.map((id) => QUESTIONS[id]), false);
      break;
    }
    case 'send': {
      const s = app.answering!;
      shareOrCopy(
        { title: 'Parisillion', text: `${s.a} locked seven answers for you. How well do you know them?`, url: linkFor(app.token) },
        'link-status',
        `Link copied. Send it to ${s.b}.`,
      );
      break;
    }
    case 'go': {
      const p = app.playing!;
      p.phase = 'ask';
      show('guess');
      break;
    }
    case 'next-q':
      nextQuestion();
      break;
    case 'self': {
      const p = app.playing!;
      const k = el.dataset.tier as TierKey;
      p.results[p.i] = { tier: k, points: TIERS[k].points, note: '', answer: p.answer ?? '', guess: p.guess };
      reveal();
      break;
    }
    case 'share-result': {
      const p = app.playing!;
      const m = heightFor(total(p.results));
      shareOrCopy(
        {
          text: `Parisillion: I climbed ${m} m of the Eiffel Tower guessing ${p.a}’s answers.\n${p.results.map((r) => TIERS[r.tier].heart).join('')}`,
          url: location.origin,
        },
        'share-status',
        'Result copied.',
      );
      break;
    }
    case 'switch': {
      const p = app.playing!;
      startAnswering(p.b, p.a);
      break;
    }
    case 'new':
      app.names = { a: '', b: '' };
      show('setup');
      break;
  }
}

function onSubmit(e: SubmitEvent) {
  const form = e.target as HTMLFormElement;
  const kind = form.dataset.form;
  if (!kind) return;
  e.preventDefault();
  if (kind === 'names') {
    const a = $<HTMLInputElement>('#nameA')!.value.trim();
    const b = $<HTMLInputElement>('#nameB')!.value.trim();
    const err = $('#setup-error')!;
    if (!a || !b) {
      err.textContent = !a ? 'Add your name.' : 'Add your person’s name.';
      $<HTMLInputElement>(!a ? '#nameA' : '#nameB')?.focus();
      return;
    }
    if (a.toLowerCase() === b.toLowerCase()) {
      err.textContent = 'Use two different names so you can tell who said what.';
      return;
    }
    startAnswering(a, b);
  }
  if (kind === 'answer') {
    const s = app.answering!;
    if (app.busy) return;
    const v = $<HTMLInputElement>('#ans')!.value.trim();
    if (!v) {
      $('#answer-error')!.textContent = 'Answer this one, or ask for a different question.';
      $<HTMLInputElement>('#ans')?.focus();
      return;
    }
    s.answers[s.i] = v;
    if (s.i < ROUND_SIZE - 1) {
      s.i += 1;
      show('answer');
    } else {
      lockAnswers();
    }
  }
  if (kind === 'guess') {
    const p = app.playing!;
    if (p.error) {
      // Retry the same guess.
      p.phase = 'ask';
    }
    submitGuess($<HTMLInputElement>('#g')?.value ?? '');
  }
}

function onKey(e: KeyboardEvent) {
  if (e.key === 'Enter' && app.screen === 'guess' && app.playing?.phase === 'reveal') {
    const t = e.target as HTMLElement;
    if (t.tagName !== 'BUTTON') {
      e.preventDefault();
      nextQuestion();
    }
  }
}

boot();
