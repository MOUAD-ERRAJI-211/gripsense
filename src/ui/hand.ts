import { Grip } from '../config';

/** Finger flexion per grip, 0 = straight, 1 = fully curled. Order: thumb, index, middle, ring, pinky.
 *  Keep roughly in sync with GRIP_ANGLES in the firmware. */
export const FLEX: Record<Grip, [number, number, number, number, number]> = {
  OPEN:   [0, 0, 0, 0, 0],
  POWER:  [1, 1, 1, 1, 1],
  PINCH:  [0.7, 0.7, 0, 0, 0],
  TRIPOD: [0.7, 0.6, 0.6, 1, 1],
  KEY:    [0.5, 1, 1, 1, 1],
  POINT:  [1, 0, 1, 1, 1],
};

const FINGERS = [
  { x: 52, h: 82 },  // index
  { x: 78, h: 92 },  // middle
  { x: 104, h: 86 }, // ring
  { x: 130, h: 68 }, // pinky
];

export function createHand(container: HTMLElement) {
  container.innerHTML = `
  <svg viewBox="0 0 200 230" role="img" aria-label="Simulated hand" class="hand">
    <g class="thumb-g"><rect class="finger thumb" x="18" y="128" width="24" height="68" rx="12"/></g>
    ${FINGERS.map((f) => `<rect class="finger" x="${f.x}" y="${120 - f.h}" width="22" height="${f.h}" rx="11"/>`).join('')}
    <rect class="palm" x="46" y="108" width="112" height="104" rx="22"/>
  </svg>`;
  const svg = container.querySelector('svg')!;
  const thumb = svg.querySelector<SVGGElement>('.thumb-g')!;
  const fingers = [...svg.querySelectorAll<SVGRectElement>('.finger:not(.thumb)')];

  return function setGrip(g: Grip | 'STOP') {
    svg.classList.toggle('stopped', g === 'STOP');
    if (g === 'STOP') return; // freeze in current pose
    const [t, ...rest] = FLEX[g];
    rest.forEach((f, i) => (fingers[i].style.transform = `scaleY(${1 - 0.72 * f})`));
    thumb.style.transform = `rotate(${-38 + 70 * t}deg)`;
    svg.setAttribute('aria-label', `Simulated hand: ${g}`);
  };
}
