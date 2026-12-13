// The Fréquence dial: a half circle from the left word (0) to the right word (100).
// It can show the target zone (bullseye and rings), and a needle that the player
// drags with a finger or mouse, or moves with the arrow keys.

import { FQ_RINGS } from '../../shared/frequence';

const W = 340;
const H = 196;
const CX = W / 2;
const CY = 176;
const R = 150; // outer radius of the face
const R_IN = 58; // inner radius (the hub cut-out)

const angle = (v: number) => Math.PI - (Math.max(0, Math.min(100, v)) / 100) * Math.PI;
const pt = (v: number, r: number) => [CX + r * Math.cos(angle(v)), CY - r * Math.sin(angle(v))] as const;

/** A ring segment between values a and b (0–100), between two radii. */
function band(a: number, b: number, r0 = R_IN + 6, r1 = R - 4): string {
  const lo = Math.max(0, Math.min(a, b));
  const hi = Math.min(100, Math.max(a, b));
  const [x0, y0] = pt(lo, r1);
  const [x1, y1] = pt(hi, r1);
  const [x2, y2] = pt(hi, r0);
  const [x3, y3] = pt(lo, r0);
  return `M${x0.toFixed(1)} ${y0.toFixed(1)} A${r1} ${r1} 0 0 1 ${x1.toFixed(1)} ${y1.toFixed(1)} L${x2.toFixed(1)} ${y2.toFixed(1)} A${r0} ${r0} 0 0 0 ${x3.toFixed(1)} ${y3.toFixed(1)}Z`;
}

function ticks(): string {
  let s = '';
  for (let v = 0; v <= 100; v += 5) {
    const long = v % 25 === 0;
    const [x0, y0] = pt(v, R + 3);
    const [x1, y1] = pt(v, R + (long ? 12 : 7));
    s += `<line x1="${x0.toFixed(1)}" y1="${y0.toFixed(1)}" x2="${x1.toFixed(1)}" y2="${y1.toFixed(1)}" class="fq-tick${long ? ' long' : ''}"/>`;
  }
  return s;
}

export function zoneMarkup(target: number): string {
  return `<g class="fq-zone">
    <path class="fq-ring r10" d="${band(target - FQ_RINGS[4], target + FQ_RINGS[4])}"/>
    <path class="fq-ring r30" d="${band(target - FQ_RINGS[3], target + FQ_RINGS[3])}"/>
    <path class="fq-ring r60" d="${band(target - FQ_RINGS[2], target + FQ_RINGS[2])}"/>
    <path class="fq-ring r85" d="${band(target - FQ_RINGS[1], target + FQ_RINGS[1])}"/>
    <path class="fq-ring r100" d="${band(target - FQ_RINGS[0], target + FQ_RINGS[0])}"/>
  </g>`;
}

export interface DialOptions {
  left: string;
  right: string;
  target?: number | null;
  needle?: number | null;
  interactive?: boolean;
  label?: string;
}

export function dialMarkup(o: DialOptions): string {
  const needle = o.needle ?? null;
  return `
  <div class="fq-dial${o.interactive ? ' is-live' : ''}">
    <svg viewBox="0 0 ${W} ${H}" class="fq-svg" ${
      o.interactive
        ? `role="slider" tabindex="0" aria-label="${o.label ?? 'Needle'}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(needle ?? 50)}" aria-valuetext="${valueText(needle ?? 50, o.left, o.right)}"`
        : 'aria-hidden="true"'
    }>
      <defs>
        <linearGradient id="fq-face" x1="0" x2="1" y1="0" y2="0">
          <stop offset="0" stop-color="#23417e"/><stop offset="0.5" stop-color="#2d4f8f"/><stop offset="1" stop-color="#23417e"/>
        </linearGradient>
        <radialGradient id="fq-glow" cx="0.5" cy="1" r="0.9"><stop offset="0" stop-color="#ffd58a" stop-opacity="0.35"/><stop offset="1" stop-color="#ffd58a" stop-opacity="0"/></radialGradient>
      </defs>
      <path class="fq-face" d="${band(0, 100, R_IN, R)}"/>
      <path class="fq-face-glow" d="${band(0, 100, R_IN, R)}" fill="url(#fq-glow)"/>
      <g class="fq-ticks">${ticks()}</g>
      <g class="fq-zone-slot${o.target != null ? ' fq-target' : ''}">${o.target != null ? zoneMarkup(o.target) : ''}</g>
      <g class="fq-needle" ${needle == null ? 'hidden' : ''} style="--a:${needleDeg(needle ?? 50)}deg">
        <line x1="${CX}" y1="${CY}" x2="${CX}" y2="${CY - R + 2}" class="fq-needle-line"/>
        <circle cx="${CX}" cy="${CY - R + 10}" r="7" class="fq-needle-tip"/>
      </g>
      <circle cx="${CX}" cy="${CY}" r="16" class="fq-hub"/>
      <circle cx="${CX}" cy="${CY}" r="5" class="fq-hub-dot"/>
    </svg>
    <div class="fq-ends"><span class="fq-end l">${o.left}</span><span class="fq-end r">${o.right}</span></div>
    ${o.target != null && !o.interactive ? `<span class="sr-only">Your secret target: ${valueText(o.target, o.left, o.right)}, ${Math.round(o.target)} of 100.</span>` : ''}
  </div>`;
}

const needleDeg = (v: number) => (Math.max(0, Math.min(100, v)) / 100) * 180 - 90;

function valueText(v: number, left: string, right: string) {
  const r = Math.round(v);
  if (r <= 15) return `Strongly ${left}`;
  if (r >= 85) return `Strongly ${right}`;
  if (r >= 45 && r <= 55) return 'In the middle';
  return r < 50 ? `Toward ${left}` : `Toward ${right}`;
}

/** Points the needle at v, animated with CSS unless instant. */
export function setNeedle(root: Element, v: number, instant = false) {
  const g = root.querySelector<SVGGElement>('.fq-needle');
  if (!g) return;
  g.removeAttribute('hidden');
  g.classList.toggle('instant', instant);
  g.style.setProperty('--a', `${needleDeg(v)}deg`);
}

export function showZone(root: Element, target: number) {
  const slot = root.querySelector('.fq-zone-slot');
  if (slot) slot.innerHTML = zoneMarkup(target);
}

/** Makes the dial draggable. Calls onChange with the new value (0–100). */
/** A needle that is not on the dial until the first touch (a needle at 50 anchors lazy guesses). */
export function bindDial(root: Element, start: number | null, left: string, right: string, onChange: (v: number) => void) {
  const svg = root.querySelector<SVGSVGElement>('.fq-svg')!;
  let value: number | null = start;
  const apply = (v: number, instant: boolean) => {
    value = Math.round(Math.max(0, Math.min(100, v)) * 10) / 10;
    setNeedle(root, value, instant);
    svg.setAttribute('aria-valuenow', String(Math.round(value)));
    svg.setAttribute('aria-valuetext', valueText(value, left, right));
    onChange(value);
  };
  const fromPointer = (e: PointerEvent) => {
    const box = svg.getBoundingClientRect();
    const x = ((e.clientX - box.left) / box.width) * W - CX;
    const y = CY - ((e.clientY - box.top) / box.height) * H;
    let a = Math.atan2(Math.max(y, 0), x); // 0 (right) … π (left)
    if (y < 0) a = x < 0 ? Math.PI : 0;
    return (1 - a / Math.PI) * 100;
  };
  let dragging = false;
  svg.addEventListener('pointerdown', (e) => {
    dragging = true;
    svg.setPointerCapture(e.pointerId);
    root.classList.add('dragging');
    apply(fromPointer(e), true);
    e.preventDefault();
  });
  svg.addEventListener('pointermove', (e) => dragging && apply(fromPointer(e), true));
  const end = () => {
    dragging = false;
    root.classList.remove('dragging');
  };
  svg.addEventListener('pointerup', end);
  svg.addEventListener('pointercancel', end);
  svg.addEventListener('keydown', (e) => {
    const step = e.shiftKey ? 10 : 1;
    if (value === null && ['ArrowLeft', 'ArrowDown', 'ArrowRight', 'ArrowUp'].includes(e.key)) apply(50, false);
    else if (value === null) {
      if (e.key === 'Home') apply(0, false);
      else if (e.key === 'End') apply(100, false);
      else return;
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') apply(value - step, false);
    else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') apply(value + step, false);
    else if (e.key === 'Home') apply(0, false);
    else if (e.key === 'End') apply(100, false);
    else return;
    e.preventDefault();
  });
  if (start !== null) apply(start, true);
}
