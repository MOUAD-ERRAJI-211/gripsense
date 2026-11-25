import type { Part } from 'firebase/ai';
import { runHybrid, AIResult, ModelKind, getInferenceMode, InferenceMode } from '../firebase';

export interface Attempt<T> {
  ai: AIResult;
  suggestion: T | string; // string = validation error
  secondOpinion: boolean;
}

export interface AskResult<T> {
  attempts: Attempt<T>[];
  /** The validated answer to act on (still subject to the confidence gate), or null. */
  final: T | null;
  /** True if STOP happened while waiting: caller must not move the arm. */
  cancelled: boolean;
  /** Set if the cloud second opinion was attempted but failed (e.g. offline). */
  secondOpinionError?: string;
}

export interface AskOptions<T> {
  threshold: number;
  askCloudWhenUnsure: boolean;
  signal: AbortSignal;
  /** Returns false once STOP has been pressed since the request started. */
  stillValid: () => boolean;
  /** Called as soon as each attempt finishes (for live UI + log). */
  onAttempt?: (a: Attempt<T>) => void;
  /** Answers that never need a second opinion (e.g. voice "STOP"). */
  skipSecondOpinion?: (s: T) => boolean;
}

/**
 * Hybrid routing with confidence escalation:
 *   1. Ask the hybrid model (on-device first with PREFER_ON_DEVICE).
 *   2. If the answer came from ON-DEVICE and is invalid or below the threshold, and
 *      "Ask cloud when unsure" is on, ask the SAME request again with an ONLY_IN_CLOUD model.
 *   3. Pick the more confident VALID answer (ties -> cloud). The caller still applies the
 *      confidence gate (auto-move vs. confirm) and the stop-epoch check.
 * STOP aborts the in-flight cloud request via `signal` and makes `stillValid()` false.
 */
export async function askWithSecondOpinion<T extends { confidence: number }>(
  kind: ModelKind,
  parts: (string | Part)[],
  validate: (text: string) => T | string,
  o: AskOptions<T>,
): Promise<AskResult<T>> {
  const attempts: Attempt<T>[] = [];
  const cancelledResult = (): AskResult<T> => ({ attempts, final: null, cancelled: true });

  const run = async (cloudOnly: boolean) => {
    const ai = await runHybrid(kind, parts, { cloudOnly, signal: o.signal });
    const a: Attempt<T> = { ai, suggestion: validate(ai.text), secondOpinion: cloudOnly };
    attempts.push(a);
    o.onAttempt?.(a);
    return a;
  };

  let first: Attempt<T>;
  try {
    first = await run(false);
  } catch (e) {
    if (!o.stillValid()) return cancelledResult();
    throw e;
  }
  if (!o.stillValid()) return cancelledResult();

  const s1 = first.suggestion;
  const unsure = typeof s1 === 'string' || (s1.confidence < o.threshold && !o.skipSecondOpinion?.(s1));
  const mode = getInferenceMode();
  const canEscalate =
    o.askCloudWhenUnsure && first.ai.source === 'on_device' && mode !== InferenceMode.ONLY_ON_DEVICE;

  let secondOpinionError: string | undefined;
  if (unsure && canEscalate) {
    try {
      await run(true);
    } catch (e) {
      if (!o.stillValid()) return cancelledResult();
      secondOpinionError = (e as Error)?.message || String(e);
    }
    if (!o.stillValid()) return cancelledResult();
  }

  const valid = attempts.filter((a): a is Attempt<T> & { suggestion: T } => typeof a.suggestion !== 'string');
  // More confident valid answer wins; on a tie the later (cloud) answer wins.
  const best = valid.reduce<(typeof valid)[number] | null>(
    (acc, a) => (!acc || a.suggestion.confidence >= acc.suggestion.confidence ? a : acc),
    null,
  );
  return { attempts, final: best ? best.suggestion : null, cancelled: false, secondOpinionError };
}
