import type { Part } from 'firebase/ai';
import { AI, GRIPS, GRIP_INFO } from '../config';
import { rulesBlock } from './rulesText';

let stream: MediaStream | null = null;

export async function startCamera(video: HTMLVideoElement) {
  if (stream) return;
  stream = await navigator.mediaDevices.getUserMedia({
    video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 } },
    audio: false,
  });
  video.srcObject = stream;
  await video.play();
}

export function stopCamera(video: HTMLVideoElement) {
  stream?.getTracks().forEach((t) => t.stop());
  stream = null;
  video.srcObject = null;
}

/** Grab the current frame, downscaled, as base64 JPEG (no data: prefix). */
export function captureFrame(video: HTMLVideoElement, canvas: HTMLCanvasElement): string {
  if (!video.videoWidth) throw new Error('Camera is not ready yet');
  const scale = Math.min(1, AI.imageMaxSide / Math.max(video.videoWidth, video.videoHeight));
  canvas.width = Math.round(video.videoWidth * scale);
  canvas.height = Math.round(video.videoHeight * scale);
  canvas.getContext('2d')!.drawImage(video, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', AI.jpegQuality).split(',')[1];
}

const gripList = GRIPS.map((g) => `- ${g}: ${GRIP_INFO[g].useFor}`).join('\n');

/** ⚡ REFLEX vision prompt. Personal rules learned by the brain are injected here. */
export function visionParts(jpegBase64: string, rules: string[]): (string | Part)[] {
  const prompt = `You are the fast reflex of a prosthetic hand. Look at the main object the user wants to pick up.
Choose the single best grip from this list:
${gripList}
${rulesBlock(rules)}Also describe the object in one short sentence for a planner that cannot see the image:
size, material, how full it is, fragility, and a weight guess (e.g. "tall plastic bottle, about half full, ~0.6 kg, not fragile").
Reply ONLY with JSON: {"object": string, "description": string, "grip": one of [${GRIPS.join(', ')}], "confidence": number 0-1, "reason": short string}.
Be honest about confidence: use below 0.6 if the object is unclear, unusual, partly hidden, or several grips could work.
If no graspable object is clearly visible, use grip "OPEN" with confidence below 0.3.`;
  return [prompt, { type: 'inlineData', inlineData: { mimeType: 'image/jpeg', data: jpegBase64 } }];
}
