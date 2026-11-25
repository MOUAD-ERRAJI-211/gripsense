import { GRIPS, GRIP_INFO, type Grip, LOCAL_VOICE_KEYWORDS } from '../config.ts';
import { rulesBlock } from './rulesText.ts';

/**
 * Local (no-AI) matching. Rules:
 *  - "stop" (or halt/freeze) ANYWHERE in the phrase => STOP. Stopping is always the safe direction.
 *  - Other keywords only match when the phrase IS the keyword (optionally with "please"),
 *    so "don't open" never matches OPEN locally — it goes to the AI instead.
 */
export function matchLocal(transcript: string): Grip | 'STOP' | null {
  const words = transcript.toLowerCase().replace(/[^a-z\s]/g, ' ').split(/\s+/).filter(Boolean);
  for (const w of words) if (LOCAL_VOICE_KEYWORDS[w] === 'STOP') return 'STOP';
  const core = words.filter((w) => w !== 'please' && w !== 'hand');
  if (core.length === 1 && LOCAL_VOICE_KEYWORDS[core[0]]) return LOCAL_VOICE_KEYWORDS[core[0]];
  return null;
}

const gripList = GRIPS.map((g) => `- ${g}: ${GRIP_INFO[g].useFor}`).join('\n');

/**
 * ⚡ REFLEX text prompt: classify the phrase as ONE grip command, a multi-step TASK, or NONE.
 * Personal rules learned by the brain are injected here.
 */
export function reflexTextParts(text: string, rules: string[]): string[] {
  return [`You are the fast reflex of a prosthetic hand. Classify what the user said.
- kind "COMMAND": the user wants ONE hand action now. Put it in "command".
- kind "TASK": the user describes a goal that needs several steps (e.g. "pour me a glass of water",
  "open the jar"). Set "command" to "NONE"; a planner will handle it.
- kind "NONE": not a hand command, or unclear. Set "command" to "NONE".
Commands:
${gripList}
- STOP: stop all movement immediately
${rulesBlock(rules)}User said: "${text.replace(/"/g, "'").slice(0, 200)}"
Reply ONLY with JSON: {"kind": "COMMAND"|"TASK"|"NONE", "command": one of [${[...GRIPS, 'STOP', 'NONE'].join(', ')}], "confidence": number 0-1, "reason": short string}.
Use confidence below 0.6 if the phrase is ambiguous.`];
}

// --- Speech recognition (Web Speech API) ------------------------------------
export function speechSupported() {
  return Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
}

/**
 * One-shot listen. Chrome's default speech recognition uses a Google server, so it needs
 * internet. If this Chrome supports on-device speech (`processLocally`), we request it.
 */
export function listenOnce(onText: (t: string) => void, onEnd: (err?: string) => void): () => void {
  const Ctor = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!Ctor) {
    onEnd('Speech recognition not supported in this browser');
    return () => {};
  }
  const rec = new Ctor();
  rec.lang = 'en-US';
  rec.interimResults = false;
  rec.maxAlternatives = 1;
  if ('processLocally' in rec) {
    try { rec.processLocally = localSpeech; } catch { /* ignore */ }
  }
  let errored: string | undefined;
  rec.onresult = (e) => {
    const r = e.results[e.results.length - 1];
    if (r?.isFinal !== false) onText(r[0].transcript);
  };
  rec.onerror = (e) => { errored = e.error; };
  rec.onend = () => onEnd(errored);
  rec.start();
  return () => rec.stop();
}

let localSpeech = false;
/** Try to enable Chrome's on-device speech recognition (newer Chrome only). Returns true if enabled. */
export async function tryEnableLocalSpeech(): Promise<boolean> {
  const SR = (window.SpeechRecognition || window.webkitSpeechRecognition) as unknown as {
    available?: (o: unknown) => Promise<string>;
    install?: (o: unknown) => Promise<boolean>;
  };
  if (!SR?.available) return false;
  try {
    const opts = { langs: ['en-US'], processLocally: true };
    let a = await SR.available(opts);
    if (a === 'downloadable' && SR.install) a = (await SR.install(opts)) ? 'available' : a;
    localSpeech = a === 'available';
  } catch {
    localSpeech = false;
  }
  return localSpeech;
}
