// What every new variant shares on the client: the page frame over the painted
// Paris scene, linking a couple (or opening one from a #c= link), calls to the
// variant's own API, and gentle polling while waiting on the other phone.
//
// Visual language follows the classic game (Gloock + Sofia Sans, enamel plaques,
// lamp gold) until the UI stream's design system lands; kit.css holds it.

import '@fontsource/gloock/400.css';
import '@fontsource-variable/sofia-sans/wght.css';
import '@fontsource-variable/sofia-sans-condensed/wght.css';
import '../../style.css';
import '../../ui/system.css';
import './kit.css';

import { api, ApiError } from '../../api';
import { device, formatKey, type Linked } from '../../device';
import { scene } from '../../scene';
import { LIMITS } from '../../shared/game';

export { ApiError, device, formatKey, scene, type Linked };

export function esc(s: unknown): string {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

/** POST /api/v/<variant>/<action>. Throws ApiError with the server's message. */
export async function vpost<T>(variant: string, action: string, body: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api/v/${variant}/${action}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  } catch {
    throw new ApiError('No connection. Check your internet and try again.', 0);
  }
  let data: any = null;
  try {
    data = await res.json();
  } catch {
    /* below */
  }
  if (res.ok && data) return data as T;
  throw new ApiError(data?.error || 'The server didn’t answer. Try again.', res.status, data ?? {});
}

export interface Frame {
  main: HTMLElement;
  /** Polite screen-reader announcement. */
  announce(text: string): void;
  /** Replaces the main panel with fresh HTML and moves focus to it. */
  render(html: string, focus?: boolean): void;
}

/** Builds the page: painted scene behind, a slim header, one main column. */
export function frame(opts: { variant: string; title: string }): Frame {
  document.title = `Parisillion · ${opts.title}`;
  document.body.dataset.v = opts.variant;
  document.body.innerHTML = `
    ${scene.markup()}
    <div class="shell v-shell" data-v="${esc(opts.variant)}">
      <header class="top v-top">
        <a class="wordmark" href="/">Parisillion</a>
        <span class="v-mode">${esc(opts.title)}</span>
      </header>
      <main id="screen" class="v-main" tabindex="-1"></main>
      <footer class="credit">A project by Shreyas Naik. <a href="/privacy.html">Privacy</a></footer>
    </div>
    <p class="sr-only" aria-live="polite" id="live"></p>`;
  scene.init();
  const main = document.getElementById('screen')!;
  return {
    main,
    announce(text) {
      const live = document.getElementById('live');
      if (live) live.textContent = text;
    },
    render(html, focus = true) {
      main.innerHTML = html;
      if (focus) main.focus({ preventScroll: true });
    },
  };
}

/** Repeats fn every ms while the page is visible; returns a stop function. */
export function poll(fn: () => unknown, ms = 3000): () => void {
  let stopped = false;
  let timer = 0;
  const tick = async () => {
    if (stopped) return;
    if (document.visibilityState === 'visible') {
      try {
        await fn();
      } catch {
        /* next tick */
      }
    }
    if (!stopped) timer = window.setTimeout(tick, ms);
  };
  timer = window.setTimeout(tick, ms);
  const vis = () => document.visibilityState === 'visible' && !stopped && fn();
  document.addEventListener('visibilitychange', vis);
  return () => {
    stopped = true;
    clearTimeout(timer);
    document.removeEventListener('visibilitychange', vis);
  };
}

/**
 * Resolves with this device's couple. Uses the linked couple if there is one
 * (or opens the one in a #c= link); otherwise shows a small link-or-join panel.
 */
/** intro.example is one short line that shows a round in action (“Who’s more likely to cry at a film?”). */
export function ensureCouple(f: Frame, intro: { heading: string; body: string; example?: string }): Promise<Linked> {
  return new Promise((resolve) => {
    const params = new URLSearchParams(location.hash.slice(1));
    const key = params.get('c');
    if (location.hash) history.replaceState(null, '', location.pathname + location.search);
    if (key) return openKey(key);
    const cur = device.current();
    if (cur) return resolve(cur);
    start();

    function start(error = '') {
      f.render(`
        <section class="v-card v-intro">
          <h1 class="v-h1">${esc(intro.heading)}</h1>
          <p class="v-lede">${esc(intro.body)}</p>
          ${intro.example ? `<p class="v-example"><span class="v-example-k">For example</span>${esc(intro.example)}</p>` : ''}
          <form class="v-form" data-k="create" novalidate>
            <label class="v-label" for="v-a">Your name</label>
            <input class="v-input" id="v-a" maxlength="${LIMITS.name}" autocomplete="given-name" required>
            <label class="v-label" for="v-b">Your person’s name</label>
            <input class="v-input" id="v-b" maxlength="${LIMITS.name}" autocomplete="off" required>
            <p class="v-error" role="alert">${esc(error)}</p>
            <div class="v-actions">
              <button class="v-btn v-primary" type="submit">Link us</button>
              <button class="v-btn v-quiet" type="button" data-k="key">I have a couple key</button>
            </div>
          </form>
        </section>`);
      f.main.querySelector('form')!.addEventListener('submit', async (e) => {
        e.preventDefault();
        const a = (f.main.querySelector<HTMLInputElement>('#v-a')!.value || '').trim();
        const b = (f.main.querySelector<HTMLInputElement>('#v-b')!.value || '').trim();
        if (!a || !b) return start('Both names, please.');
        try {
          const s = await api.create(a, b);
          const l: Linked = { key: s.key, who: 0, names: s.names, shared: false };
          device.remember(l);
          invite(l);
        } catch (err) {
          start(err instanceof Error ? err.message : 'That didn’t work. Try again.');
        }
      });
      f.main.querySelector('[data-k="key"]')!.addEventListener('click', () => askKey());
    }

    function invite(l: Linked) {
      const link = `${location.origin}${location.pathname}${location.search}#c=${l.key}`;
      f.render(`
        <section class="v-card">
          <h2 class="v-h2">You’re linked</h2>
          <p class="v-body">Send ${esc(l.names[1])} the link to play on your own phones, or pass this one back and forth. Your couple key works in every version of Parisillion.</p>
          <p class="v-key" aria-label="Couple key ${l.key.split('').join(' ')}">${formatKey(l.key)}</p>
          <div class="v-actions v-stack">
            <button class="v-btn v-primary" type="button" data-k="send">Send ${esc(l.names[1])} the link</button>
            <button class="v-btn v-secondary" type="button" data-k="one">We’re sharing this phone</button>
            <button class="v-btn v-quiet" type="button" data-k="go">Continue</button>
          </div>
          <p class="v-hint" role="status"></p>
        </section>`);
      f.main.querySelector('[data-k="send"]')!.addEventListener('click', async () => {
        const hint = f.main.querySelector('.v-hint')!;
        try {
          if (typeof navigator.share === 'function') await navigator.share({ title: 'Parisillion', url: link });
          else {
            await navigator.clipboard.writeText(link);
            hint.textContent = 'Link copied.';
          }
        } catch {
          hint.textContent = link;
        }
      });
      f.main.querySelector('[data-k="go"]')!.addEventListener('click', () => resolve(l));
      f.main.querySelector('[data-k="one"]')!.addEventListener('click', () => {
        const shared = { ...l, shared: true };
        device.update(l.key, { shared: true });
        resolve(shared);
      });
    }

    function askKey(error = '') {
      f.render(`
        <section class="v-card">
          <h2 class="v-h2">Open your game</h2>
          <form class="v-form" novalidate>
            <label class="v-label" for="v-key">Couple key</label>
            <input class="v-input v-key-input" id="v-key" maxlength="9" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="abcd-2345">
            <p class="v-error" role="alert">${esc(error)}</p>
            <div class="v-actions"><button class="v-btn v-primary" type="submit">Open</button><button class="v-btn v-quiet" type="button" data-k="back">Back</button></div>
          </form>
        </section>`);
      f.main.querySelector('form')!.addEventListener('submit', (e) => {
        e.preventDefault();
        openKey(f.main.querySelector<HTMLInputElement>('#v-key')!.value);
      });
      f.main.querySelector('[data-k="back"]')!.addEventListener('click', () => start());
    }

    async function openKey(raw: string) {
      const k = raw.toLowerCase().replace(/[^a-z0-9]/g, '');
      const known = device.all().find((l) => l.key === k);
      if (known) {
        device.remember(known);
        return resolve(known);
      }
      try {
        const s = await api.state(k, 0);
        f.render(`
          <section class="v-card">
            <h2 class="v-h2">${esc(s.names[0])} &amp; ${esc(s.names[1])}</h2>
            <p class="v-body">Which one are you?</p>
            <div class="v-actions v-pair">
              <button class="v-btn v-secondary" type="button" data-who="0">${esc(s.names[0])}</button>
              <button class="v-btn v-secondary" type="button" data-who="1">${esc(s.names[1])}</button>
            </div>
          </section>`);
        f.main.querySelectorAll<HTMLButtonElement>('[data-who]').forEach((b) =>
          b.addEventListener('click', () => {
            const l: Linked = { key: s.key, who: b.dataset.who === '1' ? 1 : 0, names: s.names, shared: false };
            device.remember(l);
            resolve(l);
          }),
        );
      } catch (err) {
        askKey(err instanceof Error ? err.message : 'That key didn’t open a game.');
      }
    }
  });
}
