import { Grip } from '../config';

/** Finger flexion per grip, 0 = straight, 1 = fully curled. Order: thumb, index, middle, ring, pinky.
 *  = the firmware's real servo angles / 180 (0 = open, 180 = closed), see GRIPS in gripsense_arm.ino. */
const deg = (...d: number[]) => d.map((x) => x / 180) as [number, number, number, number, number];
export const FLEX: Record<Grip, [number, number, number, number, number]> = {
  OPEN:   deg(0, 0, 0, 0, 0),
  POWER:  deg(180, 180, 180, 180, 180),
  PINCH:  deg(130, 130, 0, 0, 0),
  TRIPOD: deg(130, 110, 110, 180, 180),
  KEY:    deg(90, 180, 180, 180, 180),
  POINT:  deg(180, 0, 180, 180, 180),
};

// ---------------------------------------------------------------- geometry (viewBox 0 0 300 380)
type Pt = [number, number];
interface FingerDef { base: Pt; len: [number, number, number]; w: number; splay: number }

/** index, middle, ring, pinky: MCP joint position, phalanx lengths, width, in-plane splay (deg). */
const FINGERS: FingerDef[] = [
  { base: [97, 174], len: [50, 31, 25], w: 27, splay: -6 },
  { base: [135, 164], len: [56, 35, 27], w: 28, splay: -1 },
  { base: [172, 168], len: [52, 33, 26], w: 26, splay: 5 },
  { base: [205, 184], len: [40, 25, 21], w: 23, splay: 11 },
];
/** Joint angles (deg) at 100 % flex: MCP, PIP, DIP. Flexion points toward the viewer, so it is projected. */
const FLEX_ANGLES = [85, 100, 70];
const THUMB = {
  base: [102, 284] as Pt,
  len: [40, 30, 24],
  w: [29, 25, 22],
  open: [-50, -40, -32], // absolute in-plane angles (deg from "up"; negative = left)
  closed: [-12, 24, 58], // sweeps across the palm
};

const rad = (d: number) => (d * Math.PI) / 180;

interface Seg { a: Pt; b: Pt; w: number; dorsal: boolean; tip: boolean }

/** Compute every phalanx segment for a pose. */
export function handSegments(flex: readonly number[]): Seg[] {
  const segs: Seg[] = [];
  FINGERS.forEach((f, i) => {
    const k = flex[i + 1];
    const dir: Pt = [Math.sin(rad(f.splay)), -Math.cos(rad(f.splay))];
    let p: Pt = f.base;
    let cum = 0;
    f.len.forEach((L, j) => {
      cum += FLEX_ANGLES[j] * k;
      const proj = L * Math.cos(rad(cum));
      const q: Pt = [p[0] + dir[0] * proj, p[1] + dir[1] * proj];
      segs.push({ a: p, b: q, w: f.w * (1 - j * 0.09), dorsal: cum > 95, tip: j === 2 });
      p = q;
    });
  });
  const k = flex[0];
  let p = THUMB.base;
  THUMB.len.forEach((L, j) => {
    const ang = rad(THUMB.open[j] + (THUMB.closed[j] - THUMB.open[j]) * k);
    const q: Pt = [p[0] + Math.sin(ang) * L, p[1] - Math.cos(ang) * L];
    segs.push({ a: p, b: q, w: THUMB.w[j], dorsal: false, tip: j === 2 });
    p = q;
  });
  return segs;
}

const PALM = 'M70 176 C70 160 88 152 104 156 L214 166 C230 168 238 182 236 198 L226 300 C222 318 208 326 190 326 L112 326 C92 326 80 314 78 298 Z';
const CUFF = 'M100 322 L200 322 L206 368 L94 368 Z';

const f1 = (n: number) => n.toFixed(1);
const ln = (s: Seg, cls: string, w: number, off = 0) => {
  // Offset perpendicular to the segment (for the highlight line). Avoid exact zero length so round caps render.
  const dx = s.b[0] - s.a[0], dy = s.b[1] - s.a[1];
  const len = Math.hypot(dx, dy) || 1;
  const nx = (-dy / len) * off, ny = (dx / len) * off;
  const by = Math.abs(dy) + Math.abs(dx) < 0.3 ? s.b[1] + 0.3 : s.b[1];
  return `<line class="${cls}" x1="${f1(s.a[0] + nx)}" y1="${f1(s.a[1] + ny)}" x2="${f1(s.b[0] + nx)}" y2="${f1(by + ny)}" stroke-width="${f1(w)}"/>`;
};

function fingersMarkup(flex: readonly number[], detail: boolean): string {
  const segs = handSegments(flex);
  let out = '';
  for (const s of segs) {
    out += ln(s, 'rim', s.w);
    if (!detail) continue;
    out += ln(s, s.dorsal ? 'body dorsal' : 'body', s.w - 4);
    out += ln(s, 'shine', s.w * 0.16, -s.w * 0.2);
    if (s.tip && !s.dorsal) out += `<circle class="pad" cx="${f1(s.b[0])}" cy="${f1(s.b[1])}" r="2.4"/>`;
    if (s.tip && s.dorsal) out += ln({ ...s, a: [s.a[0] + (s.b[0] - s.a[0]) * 0.45, s.a[1] + (s.b[1] - s.a[1]) * 0.45] }, 'nail', s.w * 0.42);
  }
  if (detail) for (const s of segs) out += `<circle class="joint" cx="${f1(s.a[0])}" cy="${f1(s.a[1])}" r="${f1(s.w * 0.17)}"/>`;
  return out;
}

const DEFS = `<defs>
  <linearGradient id="hg-palm" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" stop-color="#2B374D"/><stop offset="0.55" stop-color="#1A2333"/><stop offset="1" stop-color="#121926"/>
  </linearGradient>
  <radialGradient id="hg-core" cx="0.5" cy="0.5" r="0.5">
    <stop offset="0" stop-color="#FFB547" stop-opacity="0.55"/><stop offset="1" stop-color="#FFB547" stop-opacity="0"/>
  </radialGradient>
  <radialGradient id="hg-halo" cx="0.5" cy="0.45" r="0.55">
    <stop offset="0" stop-color="#79D2FF" stop-opacity="0.10"/><stop offset="1" stop-color="#79D2FF" stop-opacity="0"/>
  </radialGradient>
</defs>`;

/** Static palm + cuff details (drawn once). */
const PALM_MARKUP = `
  <ellipse class="halo" cx="152" cy="220" rx="150" ry="170"/>
  <path class="palm" d="${PALM}"/>
  <path class="tendon" d="M118 318 C116 270 104 220 99 182 M140 318 C140 270 137 214 135 172 M162 318 C164 270 170 216 172 176 M184 318 C190 272 200 226 205 192"/>
  <circle class="core-glow" cx="152" cy="246" r="34"/>
  <circle class="core" cx="152" cy="246" r="11"/>
  <circle class="core-ring" cx="152" cy="246" r="19"/>
  <path class="cuff" d="${CUFF}"/>
  <line class="cuff-line" x1="102" y1="336" x2="198" y2="336"/>
  <text class="cuff-label" x="150" y="357" text-anchor="middle">GS-01 · 5 DOF</text>`;

/** Mini silhouette for grip buttons / favicon (currentColor). */
export function gripIcon(g: Grip): string {
  return `<svg viewBox="40 60 230 300" aria-hidden="true" focusable="false" class="grip-icon">
    <path d="${PALM}" fill="currentColor"/><path d="${CUFF}" fill="currentColor" opacity="0.55"/>
    <g fill="none" stroke="currentColor" stroke-linecap="round">${fingersMarkup(FLEX[g], false)}</g></svg>`;
}

const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);

/** Hero hand. Returns setGrip(g | 'STOP'). STOP freezes the current pose (like the firmware). */
export function createHand(container: HTMLElement) {
  container.innerHTML = `
  <svg viewBox="34 34 238 340" role="img" aria-label="Bionic hand: OPEN" class="hand">
    ${DEFS}${PALM_MARKUP}
    <g class="fingers" fill="none" stroke-linecap="round"></g>
  </svg>`;
  const svg = container.querySelector('svg')!;
  const fingers = svg.querySelector('.fingers')!;
  let current: number[] = [...FLEX.OPEN];
  let raf = 0;
  const draw = (f: readonly number[]) => (fingers.innerHTML = fingersMarkup(f, true));
  draw(current);

  return function setGrip(g: Grip | 'STOP') {
    svg.classList.toggle('stopped', g === 'STOP');
    cancelAnimationFrame(raf); // STOP (or a new grip) interrupts the running motion where it is
    if (g === 'STOP') return;
    svg.setAttribute('aria-label', `Bionic hand: ${g}`);
    const from = [...current];
    const to = FLEX[g];
    if (reducedMotion()) { current = [...to]; draw(current); return; }
    const t0 = performance.now();
    const dur = 480;
    svg.classList.add('moving');
    const step = (now: number) => {
      const t = Math.min(1, (now - t0) / dur);
      const e = easeOut(t);
      current = from.map((v, i) => v + (to[i] - v) * e);
      draw(current);
      if (t < 1) raf = requestAnimationFrame(step);
      else svg.classList.remove('moving');
    };
    raf = requestAnimationFrame(step);
  };
}
