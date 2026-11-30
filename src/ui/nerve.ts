/**
 * The "nervous system" view: Eyes/Voice → ⚡ REFLEX → Hand, and Reflex → ☁️ BRAIN → Advice
 * (dashed back to the hand: the user taps Apply). Pulses travel along the paths; real latencies
 * from the SDK result appear on the nodes. Purely visual, no logic depends on it.
 */
import type { AIResult } from '../firebase';

type NodeId = 'eyes' | 'voice' | 'reflex' | 'hand' | 'brain' | 'advice';
type PathId = 'eyes' | 'voice' | 'hand' | 'brain' | 'advice' | 'apply';

const NODES: Record<NodeId, { x: number; y: number; label: string; glyph: string }> = {
  eyes:   { x: 40,  y: 52,  label: 'EYES',   glyph: '<circle r="6.5" class="g"/><circle r="2.6" class="gf"/>' },
  voice:  { x: 40,  y: 160, label: 'VOICE',  glyph: '<path class="g" d="M-6 3v-6M-2 6v-12M2 4v-8M6 2v-4"/>' },
  reflex: { x: 168, y: 106, label: 'REFLEX', glyph: '<path class="gf" d="M1.5-9 -6 1.5h5l-1.5 7.5 7.5-10.5h-5z"/>' },
  hand:   { x: 316, y: 106, label: 'HAND',   glyph: '<path class="g" d="M-5 6v-7m3.3 7v-11m3.4 11v-10m3.3 10v-8M-7 2c0 4 3 7 7 7s7-3 7-6"/>' },
  brain:  { x: 168, y: 222, label: 'BRAIN',  glyph: '<path class="g" d="M-7 4a4 4 0 0 1 1-7.8 5 5 0 0 1 9.6-1 3.6 3.6 0 0 1 3.4 5.6A3.4 3.4 0 0 1 4 4z"/>' },
  advice: { x: 316, y: 222, label: 'ADVICE', glyph: '<path class="g" d="M-6-5h12v8h-7l-3 3v-3h-2z"/>' },
};
const PATHS: Record<PathId, { d: string; cls: string }> = {
  eyes:   { d: 'M62 52 C112 52 118 106 146 106', cls: 'reflex' },
  voice:  { d: 'M62 160 C112 160 118 106 146 106', cls: 'reflex' },
  hand:   { d: 'M190 106 L294 106', cls: 'reflex' },
  brain:  { d: 'M168 128 L168 200', cls: 'brain' },
  advice: { d: 'M190 222 L294 222', cls: 'brain' },
  apply:  { d: 'M316 200 L316 128', cls: 'apply' },
};

const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

export function createNerve(root: HTMLElement) {
  root.innerHTML = `
  <svg viewBox="0 0 360 262" class="nerve-svg" role="img" aria-label="Signal flow: eyes and voice to the local reflex to the hand; reflex to the cloud brain to advice">
    <g class="paths">${Object.entries(PATHS).map(([id, p]) => `<path id="np-${id}" class="np ${p.cls}" d="${p.d}"/>`).join('')}</g>
    <text class="np-note" x="324" y="168" transform="rotate(90 324 168)" text-anchor="middle">tap to apply</text>
    <g class="pulses"></g>
    ${Object.entries(NODES).map(([id, n]) => `
      <g class="nn nn-${id}" id="nn-${id}" transform="translate(${n.x} ${n.y})">
        <circle class="nn-halo" r="27"/><circle class="nn-ring" r="20"/>${n.glyph}
        <text class="nn-label" y="${n.y > 200 ? 36 : -28}" text-anchor="middle">${n.label}</text>
        <text class="nn-value" id="nv-${id}" y="${n.y > 200 ? 48 : 39}" text-anchor="middle"></text>
      </g>`).join('')}
  </svg>`;
  const svg = root.querySelector('svg')!;
  const pulses = svg.querySelector('.pulses')!;
  const node = (id: NodeId) => svg.querySelector<SVGGElement>(`#nn-${id}`)!;
  const value = (id: NodeId, text: string) => (svg.querySelector(`#nv-${id}`)!.textContent = text);
  const running = new Set<number>();

  const flash = (id: NodeId, cls = 'hit') => {
    const n = node(id);
    n.classList.remove(cls);
    void n.getBoundingClientRect(); // restart the CSS animation
    n.classList.add(cls);
  };

  /** Move a glowing dot along a path. Transform-only animation via rAF + getPointAtLength. */
  function pulse(id: PathId, ms: number, cls: string): Promise<void> {
    const path = svg.querySelector<SVGPathElement>(`#np-${id}`)!;
    path.classList.add('live');
    setTimeout(() => path.classList.remove('live'), ms + 250);
    if (reducedMotion()) return Promise.resolve();
    const len = path.getTotalLength();
    const dot = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    dot.setAttribute('class', `pulse ${cls}`);
    dot.innerHTML = '<circle class="pulse-glow" r="9"/><circle class="pulse-core" r="3.4"/>';
    pulses.appendChild(dot);
    return new Promise((resolve) => {
      const t0 = performance.now();
      let raf = 0;
      const step = (now: number) => {
        const t = Math.min(1, (now - t0) / ms);
        const e = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
        const p = path.getPointAtLength(e * len);
        dot.setAttribute('transform', `translate(${p.x.toFixed(1)} ${p.y.toFixed(1)})`);
        if (t < 1) { raf = requestAnimationFrame(step); running.add(raf); }
        else { dot.remove(); resolve(); }
      };
      raf = requestAnimationFrame(step);
      running.add(raf);
    });
  }

  const where = (ai: AIResult) => (ai.source === 'on_device' ? 'local' : 'cloud');

  return {
    /** A request leaves the eyes or the voice for the reflex. */
    input(from: 'eyes' | 'voice') {
      flash(from);
      node('reflex').classList.add('busy');
      value('reflex', 'thinking…');
      void pulse(from, 420, 'reflex');
    },
    /** Reflex answered (real SDK source + latency). */
    reflexDone(ai: AIResult, toHand: boolean) {
      const n = node('reflex');
      n.classList.remove('busy');
      n.classList.toggle('in-cloud', ai.source !== 'on_device');
      value('reflex', `${ai.ms} ms · ${where(ai)}`);
      flash('reflex');
      if (toHand) void pulse('hand', 360, 'reflex').then(() => flash('hand'));
    },
    reflexFailed(text = 'error') {
      node('reflex').classList.remove('busy');
      value('reflex', text);
    },
    brainStart() {
      node('brain').classList.remove('offline');
      node('brain').classList.add('busy');
      value('brain', 'thinking…');
      void pulse('brain', 1100, 'brain');
    },
    brainDone(ai: AIResult) {
      node('brain').classList.remove('busy', 'offline');
      value('brain', `${ai.ms} ms · cloud`);
      flash('brain');
    },
    /** The brain produced something for the user (suggestion, plan, rules). */
    adviceOut(label: string) {
      void pulse('advice', 900, 'brain').then(() => { flash('advice'); value('advice', label); });
    },
    brainIdle() {
      node('brain').classList.remove('busy');
      value('brain', '');
    },
    brainOffline(off: boolean) {
      node('brain').classList.toggle('offline', off);
      if (off) { node('brain').classList.remove('busy'); value('brain', 'offline'); }
      else if (svg.querySelector('#nv-brain')!.textContent === 'offline') value('brain', '');
    },
    /** User tapped Apply on a brain suggestion. */
    applied() {
      void pulse('apply', 500, 'brain').then(() => flash('hand'));
      value('advice', 'applied');
    },
    /** Any grip reached the arm (manual, reflex, task…). */
    handMoved() {
      flash('hand');
    },
    stop() {
      running.forEach((r) => cancelAnimationFrame(r));
      running.clear();
      pulses.innerHTML = '';
      node('reflex').classList.remove('busy');
      node('brain').classList.remove('busy');
      flash('hand', 'stopped');
    },
  };
}
export type Nerve = ReturnType<typeof createNerve>;
