// The "About us" screen: the couple map. A short, optional form each partner fills
// once, so the judge knows what a place, a name or a dish means to this couple.
// Kept out of main.ts so the screen can be restyled without touching the game flow.
//
// Contract for main.ts (and any restyle):
//   - render with mapScreen(state, opts); it returns one <section class="screen map">.
//   - the form is data-form="map"; read it with readMapForm(form) and save with api.map().
//   - data-act="lobby" leaves without saving; data-act="mapSkip" (first time only) skips to the round.
//   - mapPrompt(state) is a small lobby card offering the form; '' when not needed.

import type { CoupleState } from './api';
import './couplemap.css';
import { filledCount, MAP_FIELD_MAX, SELF_FIELDS, US_FIELDS, type MapField, type MapPart } from './shared/couple';

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

const fill = (s: string, p: string) => s.replace(/\{p\}/g, p);

function field(prefix: string, f: MapField, value: string, partner: string): string {
  const id = `${prefix}-${f.key}`;
  return `
    <div class="map-field">
      <label class="label" for="${id}">${esc(fill(f.label, partner))}</label>
      <input class="input" id="${id}" name="${prefix}.${f.key}" maxlength="${MAP_FIELD_MAX}" autocomplete="off" placeholder="${esc(f.example)}" value="${esc(value)}">
      <p class="map-why">${esc(f.why)}</p>
    </div>`;
}

function shown(part: MapPart, fields: MapField[], partner: string): string {
  const rows = fields.filter((f) => part[f.key]);
  if (!rows.length) return '<p class="map-empty">Nothing yet.</p>';
  return `<dl class="map-read">${rows
    .map((f) => `<dt>${esc(fill(f.label, partner))}</dt><dd>${esc(part[f.key])}</dd>`)
    .join('')}</dl>`;
}

export interface MapScreenOpts {
  error?: string;
  busy?: boolean;
  /** True when opened before the first round: the leave button says "Skip". */
  first?: boolean;
}

export function mapScreen(s: CoupleState, opts: MapScreenOpts = {}): string {
  const w = s.who;
  const o = w === 0 ? 1 : 0;
  const me = s.names[w];
  const them = s.names[o];
  const map = s.map ?? { 0: {}, 1: {}, us: {} };
  return `
    <section class="screen map">
      <div class="panel">
      <p class="label">Optional, about a minute</p>
      <h2>About you two</h2>
      <p class="body">The judge doesn’t know you. A few facts let it see that “Bangalore” is close to “home” for you. ${esc(them)} sees what you write here, and you see theirs. Skip anything you like.</p>
      <form class="map-form" data-form="map" novalidate>
        <fieldset>
          <legend>${esc(me)}, about you</legend>
          ${SELF_FIELDS.map((f) => field('self', f, map[w][f.key] ?? '', them)).join('')}
        </fieldset>
        <fieldset>
          <legend>About the two of you</legend>
          ${US_FIELDS.map((f) => field('us', f, map.us[f.key] ?? '', them)).join('')}
        </fieldset>
        <details class="map-theirs">
          <summary>What ${esc(them)} wrote</summary>
          ${shown(map[o], SELF_FIELDS, me)}
        </details>
        <p class="error" role="alert">${esc(opts.error ?? '')}</p>
        <div class="actions split">
          ${opts.first ? '<button class="btn quiet" type="button" data-act="mapSkip">Skip, start playing</button>' : '<button class="btn quiet" type="button" data-act="lobby">Back</button>'}
          <button class="btn primary" type="submit" ${opts.busy ? 'disabled aria-busy="true"' : ''}>${opts.busy ? 'Saving…' : 'Save'}</button>
        </div>
        <p class="hint">Kept encrypted with your rounds, and deleted with “Forget us”.</p>
      </form>
      </div>
    </section>`;
}

export function readMapForm(form: HTMLFormElement): { self: MapPart; us: MapPart } {
  const self: MapPart = {};
  const us: MapPart = {};
  for (const el of Array.from(form.querySelectorAll<HTMLInputElement>('input[name]'))) {
    const [part, key] = el.name.split('.');
    const v = el.value.replace(/\s+/g, ' ').trim();
    if (part === 'self') self[key] = v;
    if (part === 'us') us[key] = v;
  }
  return { self, us };
}

/** A lobby card offering the form; empty once this partner has written a few things. */
export function mapPrompt(s: CoupleState): string {
  const map = s.map;
  if (!map) return '';
  const n = filledCount(map, s.who);
  const total = SELF_FIELDS.length + US_FIELDS.length;
  if (n >= 3) {
    return `<p class="map-line"><button class="btn quiet small" type="button" data-act="map">About you two (${n} of ${total})</button></p>`;
  }
  return `
    <div class="map-prompt">
      <p class="map-prompt-text"><b>Help the judge know you.</b> A minute of facts, like home towns and the people you mention, makes close guesses count.</p>
      <button class="btn secondary small" type="button" data-act="map">Tell it about you two</button>
    </div>`;
}
