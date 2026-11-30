/**
 * Live listening waveform for the mic button. Bars are driven by a real AnalyserNode
 * (transform: scaleY only). If the mic can't be opened, a CSS fallback animation runs.
 */
const BARS = 9;

export function createWave(el: HTMLElement) {
  el.innerHTML = Array.from({ length: BARS }, () => '<i></i>').join('');
  const bars = [...el.querySelectorAll<HTMLElement>('i')];
  let stream: MediaStream | null = null;
  let ctx: AudioContext | null = null;
  let raf = 0;

  async function start() {
    el.classList.add('on');
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      ctx = new AudioContext();
      const an = ctx.createAnalyser();
      an.fftSize = 64;
      ctx.createMediaStreamSource(stream).connect(an);
      const data = new Uint8Array(an.frequencyBinCount);
      const loop = () => {
        an.getByteFrequencyData(data);
        bars.forEach((b, i) => {
          const v = data[2 + i * 2] / 255;
          b.style.transform = `scaleY(${(0.18 + v * 0.82).toFixed(3)})`;
        });
        raf = requestAnimationFrame(loop);
      };
      loop();
    } catch {
      el.classList.add('fake'); // CSS-only animation
    }
  }

  function stop() {
    cancelAnimationFrame(raf);
    stream?.getTracks().forEach((t) => t.stop());
    void ctx?.close();
    stream = null;
    ctx = null;
    el.classList.remove('on', 'fake');
    bars.forEach((b) => (b.style.transform = ''));
  }
  return { start, stop };
}
