import type { Part } from 'firebase/ai';
import { AI, GRIPS, GRIP_INFO } from '../config';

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

export const VISION_PROMPT = `You control a prosthetic hand. Look at the main object in the image that the user wants to pick up.
Choose the single best grip from this list:
${gripList}
Reply ONLY with JSON: {"object": string, "grip": one of [${GRIPS.join(', ')}], "confidence": number 0-1, "reason": short string}.
Be honest about confidence: use below 0.6 if the object is unclear, unusual, partly hidden, or several grips could work.
If no graspable object is clearly visible, use grip "OPEN" with confidence below 0.3.`;

/** Prompt parts for one camera frame (image + instructions). */
export function visionParts(jpegBase64: string): (string | Part)[] {
  return [VISION_PROMPT, { type: 'inlineData', inlineData: { mimeType: 'image/jpeg', data: jpegBase64 } }];
}
