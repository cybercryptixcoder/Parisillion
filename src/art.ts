// Original illustrations, drawn in code. Units in the tower are metres.

const W = (h: number) => 58 * Math.exp(-h / 85) + 4.5; // outer half-width
const LEG = (h: number) => 10 + 15 * Math.exp(-h / 60); // width of one leg
const G = (h: number) => Math.max(0, W(h) - LEG(h)); // half-gap between legs
const Y = (h: number) => 330 - h;
const f = (n: number) => +n.toFixed(2);

function range(a: number, b: number, step: number): number[] {
  const out: number[] = [];
  for (let h = a; h < b; h += step) out.push(h);
  out.push(b);
  return out;
}

/** Tower silhouette with the open arch and gaps cut out (use fill-rule evenodd). */
export function towerPath(): string {
  const right = range(0, 276, 3).map((h) => [W(h), Y(h)]);
  const crown: [number, number][] = [
    [6.2, Y(281)],
    [4.4, Y(283)],
    [4.4, Y(292)],
    [2.6, Y(297)],
    [0.9, Y(300)],
    [0.55, Y(326)],
    [0, Y(330)],
  ];
  const side = [...right, ...crown];
  const outer =
    'M' +
    side.map(([x, y]) => `${f(x)} ${f(y)}`).join('L') +
    'L' +
    side
      .slice(0, -1)
      .reverse()
      .map(([x, y]) => `${f(-x)} ${f(y)}`)
      .join('L') +
    'Z';

  // The great arch between the legs.
  const spring = 15;
  const archUp = range(0, spring, 3).map((h) => `${f(G(h))} ${f(Y(h))}`);
  const archDown = range(0, spring, 3)
    .reverse()
    .map((h) => `${f(-G(h))} ${f(Y(h))}`);
  const arch = `M${archUp.join('L')}A${f(G(spring))} 25 0 0 0 ${archDown[0]}L${archDown.slice(1).join('L')}Z`;

  // Open sky between the 1st and 2nd floors.
  const g1 = range(64, 106, 3);
  const gapUp = g1.map((h) => `${f(G(h))} ${f(Y(h))}`);
  const gapDown = [...g1].reverse().map((h) => `${f(-G(h))} ${f(Y(h))}`);
  const gap = `M${gapUp.join('L')}A${f(G(106))} 9 0 0 0 ${gapDown[0]}L${gapDown.slice(1).join('L')}Z`;

  // A thin sliver where the four legs close up above the 2nd floor.
  const s = (h: number) => G(h) * 0.75 * Math.max(0, 1 - (h - 121) / 56);
  const s1 = range(121, 177, 4);
  const sliver = `M${s1.map((h) => `${f(s(h))} ${f(Y(h))}`).join('L')}L${[...s1]
    .reverse()
    .map((h) => `${f(-s(h))} ${f(Y(h))}`)
    .join('L')}Z`;

  return outer + arch + gap + sliver;
}

const PLATFORMS = [
  { from: 57, to: 64, over: 4.2 },
  { from: 115.7, to: 121, over: 3.2 },
  { from: 276, to: 280.5, over: 3 },
];

function platforms(fill: string, rail: string): string {
  return PLATFORMS.map(({ from, to, over }) => {
    const hw = W(from) + over;
    const y = Y(to);
    const hgt = to - from;
    return `<rect x="${f(-hw)}" y="${f(y)}" width="${f(hw * 2)}" height="${f(hgt)}" rx="0.6" fill="${fill}"/>` +
      `<rect x="${f(-hw)}" y="${f(y)}" width="${f(hw * 2)}" height="0.9" fill="${rail}"/>`;
  }).join('');
}

export interface TowerOptions {
  id: string;
  labels?: boolean;
}

/** The big tower, with the lit section and the climbing marker. */
export function towerSvg({ id, labels = true }: TowerOptions): string {
  const path = towerPath();
  const tick = (m: number, label: string) => {
    const x = -(W(m) + 9);
    return `<g class="tw-tick"><line x1="${f(x + 4)}" x2="${f(x)}" y1="${f(Y(m))}" y2="${f(Y(m))}"/>` +
      `<text x="${f(x - 2.5)}" y="${f(Y(m) + 2.6)}" text-anchor="end">${label}</text></g>`;
  };
  return `<svg class="tower" viewBox="-132 -14 264 352" role="img" aria-labelledby="${id}-t">
  <title id="${id}-t">The Eiffel Tower, lit up to the height you have climbed</title>
  <defs>
    <pattern id="${id}-lattice" width="4.4" height="4.4" patternUnits="userSpaceOnUse">
      <path d="M0 0L4.4 4.4M4.4 0L0 4.4" stroke="#A3815B" stroke-width="0.42" opacity="0.75"/>
    </pattern>
    <pattern id="${id}-iron" width="4.4" height="4.4" patternUnits="userSpaceOnUse">
      <path d="M0 0L4.4 4.4M4.4 0L0 4.4" stroke="#5a3510" stroke-width="0.5" opacity="0.5"/>
    </pattern>
    <linearGradient id="${id}-warm" x1="0" x2="0" y1="0" y2="1">
      <stop offset="0" stop-color="#fff" stop-opacity="0"/>
      <stop offset="0.75" stop-color="#ffe2a8" stop-opacity="0.12"/>
      <stop offset="1" stop-color="#fff1cf" stop-opacity="0.38"/>
    </linearGradient>
    <linearGradient id="${id}-shade" x1="0" x2="1" y1="0" y2="0">
      <stop offset="0" stop-color="#fff" stop-opacity="0.16"/>
      <stop offset="0.45" stop-color="#fff" stop-opacity="0"/>
      <stop offset="1" stop-color="#000" stop-opacity="0.22"/>
    </linearGradient>
    <clipPath id="${id}-clip"><path d="${path}" clip-rule="evenodd"/>${PLATFORMS.map(({ from, to, over }) => {
      const hw = W(from) + over;
      return `<rect x="${f(-hw)}" y="${f(Y(to))}" width="${f(hw * 2)}" height="${f(to - from)}"/>`;
    }).join('')}</clipPath>
    <filter id="${id}-bloom" x="-60%" y="-20%" width="220%" height="140%" color-interpolation-filters="sRGB">
      <feGaussianBlur stdDeviation="7"/>
    </filter>
  </defs>
  <g class="tw-halo" filter="url(#${id}-bloom)"><g clip-path="url(#${id}-clip)">
    <rect class="tw-lit" x="-132" y="-14" width="264" height="352" fill="#FFB347"/>
  </g></g>
  <path d="${path}" class="tw-body" fill-rule="evenodd"/>
  <path d="${path}" fill="url(#${id}-lattice)" fill-rule="evenodd"/>
  ${platforms('#3E2C1D', '#8C6C49')}
  <g clip-path="url(#${id}-clip)">
    <rect class="tw-lit tw-lit-core" x="-132" y="-14" width="264" height="352" fill="#FFB347"/>
    <rect x="-132" y="-14" width="264" height="352" fill="url(#${id}-iron)"/>
    <rect x="-132" y="-14" width="264" height="352" fill="url(#${id}-warm)"/>
    <rect x="-132" y="-14" width="264" height="352" fill="url(#${id}-shade)"/>
  </g>
  <path d="${path}" fill="none" stroke="#3F2C1C" stroke-width="0.55" stroke-opacity="0.55" fill-rule="evenodd"/>
  ${labels ? tick(57, '1st floor') + tick(115.7, '2nd floor') + tick(276, 'Summit') : ''}
  <g class="tw-partner">
    <line x1="${f(-W(0) - 4)}" x2="${f(W(0) + 4)}" y1="${Y(0)}" y2="${Y(0)}"/>
    <circle class="tw-pdot" cx="0" cy="${Y(0)}" r="2.4"/>
    <text class="tw-plabel" x="0" y="${Y(0)}" text-anchor="end"><tspan class="tw-pname"></tspan><tspan class="tw-pnum" dx="2"></tspan><tspan class="tw-unit" dx="1.5">m</tspan></text>
  </g>
  <g class="tw-marker">
    <line x1="${f(-W(0) - 4)}" x2="${f(W(0) + 4)}" y1="${Y(0)}" y2="${Y(0)}"/>
    <circle class="tw-glow" cx="0" cy="${Y(0)}" r="9"/>
    <circle class="tw-dot" cx="0" cy="${Y(0)}" r="2.6"/>
    <text class="tw-label" x="0" y="${Y(0)}"><tspan class="tw-num">0</tspan><tspan class="tw-unit" dx="1.5">m</tspan></text>
  </g>
</svg>`;
}

/** Moves the marker and the lit section to a height in metres. */
export function setTowerHeight(root: ParentNode, m: number, animate = true) {
  root.querySelectorAll<SVGSVGElement>('svg.tower').forEach((svg) => {
    const lits = svg.querySelectorAll<SVGRectElement>('.tw-lit');
    const lit = lits[0];
    const marker = svg.querySelector<SVGGElement>('.tw-marker');
    const line = marker?.querySelector('line');
    const dot = marker?.querySelectorAll('circle');
    const label = svg.querySelector<SVGTextElement>('.tw-label');
    const num = svg.querySelector('.tw-num');
    if (!lit || !marker || !line || !dot || !label || !num) return;
    svg.classList.toggle('no-anim', !animate);
    const y = Y(m);
    const hw = (m >= 276 ? Math.max(W(Math.min(m, 290)), 3) : W(m)) + 5;
    lits.forEach((r) => (r.style.transform = `translateY(${f(y + 14)}px)`));
    marker.style.transform = `translateY(${f(-m)}px)`;
    line.setAttribute('x1', String(f(-hw)));
    line.setAttribute('x2', String(f(hw)));
    dot.forEach((c) => c.setAttribute('cx', String(f(hw + 4))));
    label.setAttribute('x', String(f(hw + 11)));
    label.setAttribute('y', String(f(Y(0) + 4.2)));
    num.textContent = String(m);
    svg.dataset.m = String(m);
  });
}

/** A second marker on the left: how high the partner climbed. Pass null to hide it. */
export function setPartnerHeight(root: ParentNode, m: number | null, name = '') {
  root.querySelectorAll<SVGSVGElement>('svg.tower').forEach((svg) => {
    const g = svg.querySelector<SVGGElement>('.tw-partner');
    if (!g) return;
    g.classList.toggle('on', m !== null);
    if (m === null) return;
    const hw = (m >= 276 ? Math.max(W(Math.min(m, 290)), 3) : W(m)) + 5;
    g.style.transform = `translateY(${f(-m)}px)`;
    const line = g.querySelector('line')!;
    line.setAttribute('x1', String(f(-hw)));
    line.setAttribute('x2', String(f(hw)));
    g.querySelector('circle')!.setAttribute('cx', String(f(-hw - 4)));
    const label = g.querySelector<SVGTextElement>('.tw-plabel')!;
    label.setAttribute('x', String(f(-hw - 10)));
    label.setAttribute('y', String(f(Y(0) + 4.2)));
    g.querySelector('.tw-pname')!.textContent = name ? name + ' ' : '';
    g.querySelector('.tw-pnum')!.textContent = String(m);
  });
}

/** Small tower that fills with lamplight; used as an altimeter in the header. */
export function miniTowerSvg(id: string): string {
  const path = towerPath();
  return `<svg class="mini-tower" viewBox="-66 -2 132 334" aria-hidden="true">
  <defs><clipPath id="${id}-c"><path d="${path}" clip-rule="evenodd"/>${PLATFORMS.map(({ from, to, over }) => {
    const hw = W(from) + over;
    return `<rect x="${f(-hw)}" y="${f(Y(to))}" width="${f(hw * 2)}" height="${f(to - from)}"/>`;
  }).join('')}</clipPath></defs>
  <g clip-path="url(#${id}-c)">
    <rect x="-66" y="-2" width="132" height="334" class="mt-base"/>
    <rect class="mt-lit" x="-66" y="-2" width="132" height="334"/>
  </g>
</svg>`;
}

export function setMiniHeight(root: ParentNode, m: number) {
  root.querySelectorAll<SVGRectElement>('.mt-lit').forEach((r) => {
    r.style.transform = `translateY(${f(Y(m) + 2)}px)`;
  });
}

/** Paris rooftops: zinc mansards, dormers, chimney stacks and their pots. */
export function roofsSvg(): string {
  let seed = 11;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const width = 1600;
  const ground = 200;
  let x = -20;
  const back: string[] = [];
  const front: string[] = [];
  const windows: string[] = [];
  while (x < width + 20) {
    const w = 110 + rnd() * 120;
    const top = 92 + rnd() * 26;
    const roofH = 30 + rnd() * 12;
    const inset = 10 + rnd() * 6;
    const parts = front;
    // facade
    parts.push(`<rect x="${f(x)}" y="${f(top)}" width="${f(w)}" height="${f(ground - top)}" class="rf-facade"/>`);
    // cornice
    parts.push(`<rect x="${f(x - 3)}" y="${f(top - 3)}" width="${f(w + 6)}" height="4" class="rf-cornice"/>`);
    // mansard
    parts.push(
      `<path d="M${f(x)} ${f(top - 3)}L${f(x + inset)} ${f(top - roofH)}L${f(x + w - inset)} ${f(top - roofH)}L${f(x + w)} ${f(top - 3)}Z" class="rf-roof"/>`,
    );
    // dormers
    const n = Math.max(2, Math.floor((w - 2 * inset) / 34));
    for (let i = 0; i < n; i++) {
      const dx = x + inset + 10 + (i * (w - 2 * inset - 20)) / Math.max(1, n - 1) - 5;
      const dy = top - roofH * 0.72;
      parts.push(`<path d="M${f(dx)} ${f(dy + 14)}V${f(dy + 4)}A5 5 0 0 1 ${f(dx + 10)} ${f(dy + 4)}V${f(dy + 14)}Z" class="rf-dormer"/>`);
      windows.push(`x="${f(dx + 2.5)}" y="${f(dy + 5)}" width="5" height="8" rx="2.5"`);
    }
    // facade windows
    for (let row = 0; row < 3; row++) {
      for (let i = 0; i < n; i++) {
        const wx = x + inset + 8 + (i * (w - 2 * inset - 16)) / Math.max(1, n - 1) - 4;
        const wy = top + 12 + row * 30;
        if (wy + 18 > ground) continue;
        windows.push(`x="${f(wx)}" y="${f(wy)}" width="8" height="17"`);
      }
    }
    // chimney stacks with pots
    const stacks = 1 + Math.floor(rnd() * 2);
    for (let s = 0; s < stacks; s++) {
      const cw = 14 + rnd() * 12;
      const cx = x + inset + rnd() * (w - 2 * inset - cw);
      const ch = 14 + rnd() * 14;
      const cy = top - roofH - ch + 2;
      back.push(`<rect x="${f(cx)}" y="${f(cy)}" width="${f(cw)}" height="${f(ch)}" class="rf-stack"/>`);
      const pots = Math.max(2, Math.floor(cw / 5));
      for (let p = 0; p < pots; p++) {
        const px = cx + 1.5 + (p * (cw - 5)) / Math.max(1, pots - 1);
        const ph = 4 + rnd() * 4;
        back.push(`<rect x="${f(px)}" y="${f(cy - ph)}" width="2.6" height="${f(ph)}" class="rf-pot"/>`);
      }
    }
    x += w - 1;
  }
  // A fixed, shuffled switch-on order, so lights come on scattered across the city.
  const order = windows.map((_, i) => i);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  const panes = windows.map((w) => `<rect ${w} class="rf-pane"/>`).join('');
  const lamps = windows.map((w, i) => `<rect ${w} class="rf-lamp" data-o="${order[i]}"/>`).join('');
  return `<svg class="roofs-svg" viewBox="0 0 ${width} ${ground}" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
  <defs><filter id="win-glow" x="-30%" y="-60%" width="160%" height="220%" color-interpolation-filters="sRGB">
    <feGaussianBlur in="SourceGraphic" stdDeviation="4.5" result="b"/>
    <feMerge><feMergeNode in="b"/><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
  </filter></defs>
  ${back.join('')}${front.join('')}${panes}<g class="rf-lamps" filter="url(#win-glow)">${lamps}</g></svg>`;
}

/** Switches city windows on or off so that `fraction` of them glow. */
export function setCityLights(fraction: number, cascade = false, keepOff = 0) {
  const lamps = Array.from(document.querySelectorAll<SVGRectElement>('.rf-lamp'));
  const n = lamps.length;
  const want = Math.round(Math.max(0, Math.min(1, fraction)) * n) - keepOff;
  let k = 0;
  lamps
    .sort((a, b) => Number(a.dataset.o) - Number(b.dataset.o))
    .forEach((el, i) => {
      const on = i < want;
      if (on === el.classList.contains('on')) return;
      el.style.setProperty('--d', cascade ? `${k++ * 55}ms` : '0ms');
      el.classList.toggle('on', on);
    });
}

/** Twinkle: one random window changes state. Keeps the city looking lived in. */
export function twinkle() {
  const lamps = document.querySelectorAll<SVGRectElement>('.rf-lamp');
  if (!lamps.length) return;
  const el = lamps[Math.floor(Math.random() * lamps.length)];
  el.style.setProperty('--d', '0ms');
  el.classList.toggle('on');
}

/** A sky of faint stars for when the climb runs into the night. */
export function starsSvg(): string {
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const dots: string[] = [];
  for (let i = 0; i < 70; i++) {
    const x = rnd() * 1000;
    const y = Math.pow(rnd(), 1.6) * 520;
    const r = 0.6 + rnd() * 1.1;
    dots.push(`<circle cx="${f(x)}" cy="${f(y)}" r="${f(r)}" style="--tw:${f(2.5 + rnd() * 5)}s;--td:${f(-rnd() * 6)}s"/>`);
  }
  return `<svg class="stars-svg" viewBox="0 0 1000 1000" preserveAspectRatio="xMidYMin slice" aria-hidden="true">${dots.join('')}</svg>`;
}

/** A brass love lock with both names on it. */
export function loveLockSvg(a: string, b: string, closed = true): string {
  const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
  const names = `${esc(a)} &amp; ${esc(b)}`;
  const size = names.length > 18 ? 9.5 : names.length > 13 ? 11 : 13;
  return `<svg class="lock${closed ? ' closed' : ''}" viewBox="0 0 120 150" role="img" aria-label="A love lock engraved ${esc(a)} and ${esc(b)}">
  <defs>
    <linearGradient id="brass" x1="0" x2="1" y1="0" y2="1">
      <stop offset="0" stop-color="#E8C77D"/><stop offset="0.5" stop-color="#C99A45"/><stop offset="1" stop-color="#9A7030"/>
    </linearGradient>
    <linearGradient id="steel" x1="0" x2="1"><stop offset="0" stop-color="#C9CED4"/><stop offset="0.5" stop-color="#F2F4F6"/><stop offset="1" stop-color="#8E97A1"/></linearGradient>
  </defs>
  <g class="lock-shackle"><path d="M32 70V44a28 28 0 0 1 56 0v26" fill="none" stroke="url(#steel)" stroke-width="11" stroke-linecap="round"/></g>
  <rect x="10" y="62" width="100" height="80" rx="16" fill="url(#brass)"/>
  <rect x="10" y="62" width="100" height="80" rx="16" fill="none" stroke="#7A5524" stroke-opacity="0.45"/>
  <path d="M18 70h84" stroke="#fff" stroke-opacity="0.35" stroke-width="2" stroke-linecap="round"/>
  <text x="60" y="${f(96 + size / 3)}" text-anchor="middle" class="lock-names" font-size="${size}">${names}</text>
  <circle cx="60" cy="118" r="4.5" fill="#6E4C1E"/><path d="M58.4 120h3.2l1.2 9h-5.6z" fill="#6E4C1E"/>
</svg>`;
}
