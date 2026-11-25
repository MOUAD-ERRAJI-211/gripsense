import { GRIPS, GRIP_INFO, Grip, LOCAL_VOICE_KEYWORDS } from '../config';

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

/** Prompt for mapping a spoken/typed phrase to one command (text-only model). */
export function voiceParts(text: string): string[] {
  return [`You map spoken commands for a prosthetic hand to one command.
Commands:
${gripList}
- STOP: stop all movement immediately
- NONE: the phrase is not a hand command or is unclear
User said: "${text.replace(/"/g, "'").slice(0, 200)}"
Reply ONLY with JSON: {"command": one of [${[...GRIPS, 'STOP', 'NONE'].join(', ')}], "confidence": number 0-1, "reason": short string}.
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
