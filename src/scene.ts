// The world behind the interface. Screens describe what they want (how dark, how high,
// how many windows lit) and the scene eases into it.
//
// Two renderings share one interface. The painted scene (src/stills.ts) is a generated
// Paris painting whose real lights switch one by one, the Living Stills way. The drawn
// scene (SVG tower and rooftops) is the fallback while the painting loads, or when a
// browser has no WebGL2.

import {
  loveLockSvg,
  miniTowerSvg,
  roofsSvg,
  setCityLights,
  setMiniHeight,
  setPartnerHeight,
  setTowerHeight,
  starsSvg,
  towerSvg,
  twinkle,
} from './art';
import { Still, type StillLight } from './stills';

export interface SceneState {
  sky?: number; // 0 early evening … 1 night
  height?: number; // metres climbed, 0–330
  lights?: number; // share of city windows lit, 0–1
  cascade?: boolean; // switch the new lights on one after another
  dimOne?: boolean; // turn one light off (a missed guess)
  marker?: boolean; // show the height marker on the tower
  animate?: boolean;
  partner?: number | null; // the partner's height, as a second marker
  partnerName?: string;
  camera?: 'wide' | 'tower';
}

const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');

// An evening that deepens as you climb: early evening, blue hour, night.
const SKY = [
  { p: 0, top: [70, 89, 138], mid: [146, 126, 152], low: [238, 172, 124] },
  { p: 0.5, top: [40, 54, 104], mid: [94, 86, 138], low: [212, 136, 110] },
  { p: 1, top: [13, 19, 46], mid: [36, 40, 84], low: [112, 76, 98] },
];

function setSkyCss(p: number) {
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

// ---------- the painted scene ----------

let still: Still | null = null;
let cityOrder: StillLight[] = [];
let towerLights: StillLight[] = [];
let lastMarkTick = 0;
const current = { sky: 0.5, height: 0, lights: 0.5, marker: false, partner: null as number | null, partnerName: '', camera: 'wide' as 'wide' | 'tower' };
const shown = { me: 0, partner: 0 };
let scrollBoost = 0;

function towerY(m: number): number {
  const t = still!.scene.tower!;
  return t.baseY - (t.baseY - t.topY) * (Math.max(0, Math.min(330, m)) / 330);
}

function placeMarks() {
  const box = document.querySelector<HTMLElement>('.still-marks');
  if (!still || !box) return;
  const t = still.scene.tower;
  const me = box.querySelector<HTMLElement>('.mark.me')!;
  const pa = box.querySelector<HTMLElement>('.mark.partner')!;
  if (!t) {
    me.hidden = pa.hidden = true;
    return;
  }
  // The marker eases up the tower alongside its lights. Time-based, so it climbs at the
  // same speed on a 60 Hz phone, a 120 Hz phone and a slow laptop (about 0.8 s to arrive).
  const now = performance.now();
  const dt = Math.min(0.25, lastMarkTick ? (now - lastMarkTick) / 1000 : 1 / 60);
  lastMarkTick = now;
  const ease = reduceMotion.matches ? 1 : 1 - Math.exp(-dt / 0.24);
  shown.me += (current.height - shown.me) * ease;
  if (Math.abs(current.height - shown.me) < 0.5) shown.me = current.height;
  const p = still.toScreen(t.x, towerY(shown.me));
  me.hidden = !current.marker;
  me.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px)`;
  me.querySelector('span')!.innerHTML = `${Math.round(shown.me)}&#8202;m`;
  pa.hidden = !current.marker || current.partner === null;
  if (current.partner !== null) {
    shown.partner += (current.partner - shown.partner) * ease;
    if (Math.abs(current.partner - shown.partner) < 0.5) shown.partner = current.partner;
    const q = still.toScreen(t.x, towerY(shown.partner));
    pa.style.transform = `translate(${q.x.toFixed(1)}px, ${q.y.toFixed(1)}px)`;
    pa.querySelector('span')!.innerHTML = `${current.partnerName ? current.partnerName + ' ' : ''}${Math.round(shown.partner)}&#8202;m`;
  }
}

function paintTower(m: number, animate: boolean) {
  if (!still?.scene.tower) return;
  const y = towerY(m);
  const t = still.scene.tower;
  const span = Math.max(1, t.baseY - t.topY);
  for (const L of towerLights) {
    const on = L.y >= y - 2;
    const delay = animate && on ? ((t.baseY - L.y) / span) * 1300 : 0;
    still.fade(L.id, on ? 1 : 0, delay, animate ? 650 : 1);
  }
}

function paintCity(fraction: number, cascade: boolean, keepOff = 0) {
  if (!still) return;
  const want = Math.round(Math.max(0, Math.min(1, fraction)) * cityOrder.length) - keepOff;
  let k = 0;
  cityOrder.forEach((L, i) => {
    const on = i < want;
    if ((still!.levelOf(L.id) > 0.5) === on) return;
    still!.fade(L.id, on ? 1 : 0, cascade && on ? k++ * 45 : 0, cascade ? 650 : 300);
  });
  still.fade(0, Math.max(0.15, fraction), 0, 900); // the far-off glow follows the city
}

function paintSky(p: number) {
  if (!still) return;
  still.setAmbient(1 - 0.42 * p);
  still.setNight([1 - 0.12 * p, 1 - 0.08 * p, 1 + 0.02 * p]);
}

/**
 * The camera. While guessing it follows the climb: the point you've reached on the tower is held
 * in view and the city slides down past it, nearer roofs faster than farther ones. Elsewhere it
 * holds a wider shot of the tower. On phones the interface sits low, so the tower sits high.
 */
function cameraFor(kind: 'wide' | 'tower', opts: { scroll?: number; dur?: number } = {}) {
  if (!still?.scene.tower) return;
  const sc = still.scene;
  const t = sc.tower!;
  const portrait = sc.h > sc.w;
  const narrow = innerWidth < 900;
  const px = t.x / sc.w;
  const dur = reduceMotion.matches ? 0 : (opts.dur ?? 1800);
  const climb = current.height / 330;
  const scroll = opts.scroll ?? 0;
  const sx = narrow ? 0.5 : 0.7;
  if (kind === 'tower') {
    const py = towerY(current.height) / sc.h;
    still.setCrane(climb);
    still.setAnchor(px, py, sx, narrow ? 0.3 : 0.5, portrait ? 1.28 : 1.22, dur);
  } else {
    const mid = (t.topY + t.baseY) / 2 / sc.h;
    still.setCrane(0.15 + 0.5 * scroll);
    still.setAnchor(px, mid - 0.04 * scroll, sx, narrow ? 0.24 : 0.42, (portrait ? 1.1 : 1.08) + 0.06 * scroll, scroll ? 0 : dur);
  }
}

async function openPainting() {
  const canvas = document.querySelector<HTMLCanvasElement>('canvas.still');
  if (!canvas) return;
  const portrait = innerHeight > innerWidth * 1.1;
  const dir = `/scenes/${portrait ? 'portrait' : 'landscape'}`;
  try {
    const head = await fetch(`${dir}/scene.json`, { method: 'HEAD' });
    if (!head.ok) return;
    const s = await Still.open(canvas, dir);
    if (!s) return;
    still = s;
    // A fixed, scattered switch-on order for the city; the tower climbs bottom to top.
    let seed = 17;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
    cityOrder = s.scene.lights.filter((l) => l.kind === 'city').map((l) => ({ l, r: rnd() })).sort((a, b) => a.r - b.r).map((x) => x.l);
    towerLights = s.scene.lights.filter((l) => l.kind === 'tower');
    s.onFrame = placeMarks;
    paintSky(current.sky);
    paintTower(current.height, false);
    paintCity(current.lights, false);
    s.sway = !reduceMotion.matches;
    cameraFor(current.camera, { dur: 0 });
    window.addEventListener('resize', () => {
      s.resize();
      cameraFor(current.camera, { dur: 0 });
    });
    // a gentle tilt with the mouse on desktop
    window.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse' || reduceMotion.matches) return;
      s.setTilt((e.clientX / innerWidth - 0.5) * 2, (e.clientY / innerHeight - 0.5) * 2);
    });
    document.body.classList.add('painted');
  } catch (e) {
    console.warn('painted scene unavailable', e);
  }
}

// ---------- shared interface ----------

let twinkler = 0;

export const scene = {
  markup: () => `
    <div class="sky" aria-hidden="true"></div>
    <div class="stars" aria-hidden="true">${starsSvg()}</div>
    <div class="haze" aria-hidden="true"></div>
    <div class="stage" aria-hidden="true">${towerSvg({ id: 'big' })}</div>
    <div class="roofs" aria-hidden="true">${roofsSvg()}</div>
    <canvas class="still" aria-hidden="true"></canvas>
    <div class="still-marks" aria-hidden="true"><div class="mark partner" hidden><i></i><span></span></div><div class="mark me" hidden><i></i><span></span></div></div>
    <div class="grain" aria-hidden="true"></div>`,

  altimeter: () => miniTowerSvg('mini'),

  loveLock: loveLockSvg,

  init() {
    setSkyCss(0.5);
    openPainting();
    // On the home page the city wakes up as you scroll down.
    window.addEventListener(
      'scroll',
      () => {
        if (document.body.dataset.screen !== 'home') return;
        const max = Math.max(1, document.documentElement.scrollHeight - innerHeight);
        scrollBoost = Math.min(1, scrollY / max);
        if (still) {
          paintCity(current.lights + (1 - current.lights) * scrollBoost, true);
          cameraFor('wide', { scroll: scrollBoost });
        } else setCityLights(current.lights + (1 - current.lights) * scrollBoost, true);
      },
      { passive: true },
    );
  },

  set(s: SceneState) {
    const animate = (s.animate ?? true) && !reduceMotion.matches;
    if (s.sky !== undefined) {
      current.sky = s.sky;
      setSkyCss(s.sky);
      paintSky(s.sky);
    }
    if (s.height !== undefined) {
      const m = Math.round(s.height);
      if (!animate) shown.me = m;
      const moved = m !== current.height;
      current.height = m;
      if (moved && current.camera === 'tower' && s.camera === undefined) cameraFor('tower', { dur: animate ? 2200 : 0 });
      setTowerHeight(document, m, animate);
      setMiniHeight(document, m);
      paintTower(m, animate);
      const label = document.querySelector('.alti-m');
      if (label) label.innerHTML = `${m}&#8202;m`;
    }
    if (s.marker !== undefined) {
      current.marker = s.marker;
      document.body.classList.toggle('no-marker', !s.marker);
    }
    if (s.partner !== undefined) {
      current.partner = s.partner;
      current.partnerName = s.partnerName ?? '';
      setPartnerHeight(document, s.partner, s.partnerName);
    }
    if (s.lights !== undefined) {
      current.lights = s.lights;
      setCityLights(s.lights, !!s.cascade && !reduceMotion.matches, s.dimOne ? 1 : 0);
      paintCity(s.lights, !!s.cascade && !reduceMotion.matches, s.dimOne ? 1 : 0);
    } else if (s.dimOne) {
      setCityLights(current.lights, false, 1);
      paintCity(current.lights, false, 1);
    }
    if (s.camera !== undefined) {
      const changed = s.camera !== current.camera;
      current.camera = s.camera;
      if (changed || s.camera === 'tower') cameraFor(s.camera, { dur: animate ? 1800 : 0 });
    }
    placeMarks();
  },

  ambient(on: boolean) {
    clearInterval(twinkler);
    twinkler = 0;
    scrollBoost = 0;
    if (!on || reduceMotion.matches) return;
    twinkler = window.setInterval(() => {
      if (still && cityOrder.length) {
        const L = cityOrder[Math.floor(Math.random() * cityOrder.length)];
        still.fade(L.id, still.levelOf(L.id) > 0.5 ? 0 : 1, 0, 600);
      } else twinkle();
    }, 1500);
  },
};

// Development only: lets test scripts drive the scene directly.
if (import.meta.env.DEV) (window as unknown as { __scene: typeof scene }).__scene = scene;
