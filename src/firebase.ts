/**
 * ============================================================================
 *  FIREBASE AI LOGIC — LOCAL "REFLEXES" + CLOUD "BRAIN"
 * ============================================================================
 *  Both roles come from the same SDK (`firebase/ai`) and complement each other:
 *
 *  ⚡ REFLEX models: getGenerativeModel(ai, { mode: InferenceMode.PREFER_ON_DEVICE, ... })
 *     Fast + private, run on Gemini Nano in Chrome. Jobs: see the object and pick a grip,
 *     map a phrase to a grip, decide "single command vs. task".
 *     Two instances on purpose (vision = text+image, text = text only): Chrome checks
 *     on-device availability per declared input type, so text reflexes stay on-device even
 *     where Nano can't take images.
 *     Accessibility note: on devices without Gemini Nano (e.g. Android Chrome) the SDK runs the
 *     reflexes in the cloud instead, so the app works anywhere. That is NOT what the cloud is for.
 *
 *  ☁️ BRAIN models: getGenerativeModel(ai, { mode: InferenceMode.ONLY_IN_CLOUD, ... })
 *     Deep reasoning on TEXT only (never camera images): double-check the grip in parallel,
 *     plan multi-step tasks, learn personal rules that are injected back into the reflex prompts,
 *     therapist report, troubleshooting.
 */
import { initializeApp, FirebaseApp } from 'firebase/app';
import { initializeAppCheck, ReCaptchaEnterpriseProvider } from 'firebase/app-check';
import {
  getAI,
  getGenerativeModel,
  GoogleAIBackend,
  InferenceMode,
  Schema,
  GenerativeModel,
  AI as FirebaseAI,
  Part,
  LanguageModelExpected,
  ObjectSchema,
} from 'firebase/ai';
import { AI, GRIPS } from './config';

export { InferenceMode };
export type Mode = (typeof InferenceMode)[keyof typeof InferenceMode];

// NOTE: read import.meta.env.* directly (not via an alias) so Vite replaces each value at build
// time and removes the dev-only debug-token branch from the production bundle.
const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};
const recaptchaSiteKey = import.meta.env.VITE_RECAPTCHA_ENTERPRISE_SITE_KEY;

const hasFirebaseConfig = Boolean(firebaseConfig.apiKey && firebaseConfig.projectId && firebaseConfig.appId);

/**
 * AI is enabled ONLY when App Check can be initialized first (fail closed):
 * no reCAPTCHA Enterprise key -> no App Check -> no AI calls at all.
 */
export const firebaseConfigured = hasFirebaseConfig && Boolean(recaptchaSiteKey);
export const aiDisabledReason = !hasFirebaseConfig
  ? 'AI disabled: add your Firebase config to .env (see README). Manual grips, Mock arm and STOP still work.'
  : !recaptchaSiteKey
    ? 'AI disabled: App Check is required. Add VITE_RECAPTCHA_ENTERPRISE_SITE_KEY to .env (see README).'
    : null;

let app: FirebaseApp | null = null;
let ai: FirebaseAI | null = null;

if (firebaseConfigured) {
  app = initializeApp(firebaseConfig);

  // --- 1. App Check FIRST, before the AI service exists ----------------------
  // Dev only (`npm run dev`): debug token. `true` makes the SDK print a token in the console that you
  // register in Firebase Console > App Check > Manage debug tokens. This branch is compiled out of
  // production builds (`npm run build`), where reCAPTCHA Enterprise is the only provider.
  if (import.meta.env.DEV) {
    self.FIREBASE_APPCHECK_DEBUG_TOKEN = import.meta.env.VITE_APPCHECK_DEBUG_TOKEN || true;
  }
  initializeAppCheck(app, {
    provider: new ReCaptchaEnterpriseProvider(recaptchaSiteKey!),
    isTokenAutoRefreshEnabled: true,
  });

  // --- 2. Firebase AI Logic (Gemini Developer API backend: free tier) --------
  ai = getAI(app, { backend: new GoogleAIBackend() });
}

const GRIP_ENUM = [...GRIPS];
const COMMAND_ENUM = [...GRIPS, 'STOP', 'NONE'];

// ---------------------------------------------------------------------------
// REFLEX schemas. On-device (Chrome Prompt API) takes plain JSON Schema via
// `responseConstraint`; cloud takes the SDK's Schema builder via `responseSchema`.
// ---------------------------------------------------------------------------
const reflexVisionJson = {
  type: 'object',
  properties: {
    object: { type: 'string' },
    description: { type: 'string' },
    grip: { type: 'string', enum: GRIP_ENUM },
    confidence: { type: 'number', minimum: 0, maximum: 1 },
    reason: { type: 'string' },
  },
  required: ['object', 'description', 'grip', 'confidence', 'reason'],
};
const reflexVisionCloud = Schema.object({
  properties: {
    object: Schema.string(),
    description: Schema.string(),
    grip: Schema.enumString({ enum: GRIP_ENUM }),
    confidence: Schema.number(),
    reason: Schema.string(),
  },
});
const reflexTextJson = {
  type: 'object',
  properties: {
    kind: { type: 'string', enum: ['COMMAND', 'TASK', 'NONE'] },
    command: { type: 'string', enum: COMMAND_ENUM },
    confidence: { type: 'number', minimum: 0, maximum: 1 },
    reason: { type: 'string' },
  },
  required: ['kind', 'command', 'confidence', 'reason'],
};
const reflexTextCloud = Schema.object({
  properties: {
    kind: Schema.enumString({ enum: ['COMMAND', 'TASK', 'NONE'] }),
    command: Schema.enumString({ enum: COMMAND_ENUM }),
    confidence: Schema.number(),
    reason: Schema.string(),
  },
});

// ---------------------------------------------------------------------------
// BRAIN schemas (cloud only).
// ---------------------------------------------------------------------------
const brainSchemas: Record<BrainJob, ObjectSchema> = {
  check: Schema.object({
    properties: {
      agree: Schema.boolean(),
      betterGrip: Schema.enumString({ enum: [...GRIPS, 'NONE'] }), // NONE = no better grip
      advice: Schema.string(),
    },
  }),
  task: Schema.object({
    properties: {
      goal: Schema.string(),
      steps: Schema.array({
        items: Schema.object({
          properties: { grip: Schema.enumString({ enum: GRIP_ENUM }), instruction: Schema.string() },
        }),
      }),
    },
  }),
  learn: Schema.object({ properties: { rules: Schema.array({ items: Schema.string() }) } }),
  report: Schema.object({ properties: { report: Schema.string() } }),
  help: Schema.object({
    properties: { steps: Schema.array({ items: Schema.string() }), safety: Schema.string() },
  }),
};

const TEXT_EN: LanguageModelExpected = { type: 'text', languages: ['en'] };

export type ReflexKind = 'vision' | 'text';
export type BrainJob = 'check' | 'task' | 'learn' | 'report' | 'help';

function requireAI() {
  if (!ai) throw new Error('Firebase is not configured (see .env.example).');
  return ai;
}

/** ⚡ REFLEX: hybrid, PREFER_ON_DEVICE by default (Settings can switch modes for the demo). */
function buildReflex(kind: ReflexKind, mode: Mode): GenerativeModel {
  const vision = kind === 'vision';
  return getGenerativeModel(requireAI(), {
    mode,
    onDeviceParams: {
      createOptions: {
        expectedInputs: vision ? [TEXT_EN, { type: 'image' }] : [TEXT_EN],
        expectedOutputs: [TEXT_EN],
      },
      promptOptions: { responseConstraint: vision ? reflexVisionJson : reflexTextJson },
    },
    inCloudParams: {
      model: AI.cloudModel, // always explicit
      generationConfig: {
        temperature: 0.2,
        responseMimeType: 'application/json',
        responseSchema: vision ? reflexVisionCloud : reflexTextCloud,
      },
    },
  });
}

/** ☁️ BRAIN: ONLY_IN_CLOUD, text in / validated JSON out. */
function buildBrain(job: BrainJob): GenerativeModel {
  return getGenerativeModel(requireAI(), {
    mode: InferenceMode.ONLY_IN_CLOUD,
    inCloudParams: {
      model: AI.brainModel, // always explicit
      generationConfig: {
        temperature: job === 'report' ? 0.5 : 0.3,
        responseMimeType: 'application/json',
        responseSchema: brainSchemas[job],
      },
    },
  });
}

let reflexMode: Mode = InferenceMode.PREFER_ON_DEVICE;
let reflexModels: Partial<Record<ReflexKind, GenerativeModel>> = {};
const brainModels: Partial<Record<BrainJob, GenerativeModel>> = {};

export function setReflexMode(mode: Mode) {
  reflexMode = mode;
  reflexModels = {}; // rebuilt lazily
}
export function getReflexMode() {
  return reflexMode;
}

/** True if this browser exposes Chrome's built-in Prompt API (Gemini Nano). */
export function hasPromptApi() {
  return typeof window !== 'undefined' && 'LanguageModel' in window;
}

export type Role = 'reflex' | 'brain';
export interface AIResult {
  text: string;
  role: Role;
  source: 'on_device' | 'in_cloud';
  ms: number;
}

async function timed(model: GenerativeModel, role: Role, parts: (string | Part)[], signal?: AbortSignal): Promise<AIResult> {
  const t0 = performance.now();
  const result = await model.generateContent(parts, signal ? { signal } : undefined);
  return {
    text: result.response.text(),
    role,
    source: result.response.inferenceSource === 'on_device' ? 'on_device' : 'in_cloud',
    ms: Math.round(performance.now() - t0),
  };
}

/** ⚡ Run a reflex. `source` in the result says where it really ran. */
export async function runReflex(kind: ReflexKind, parts: (string | Part)[], signal?: AbortSignal): Promise<AIResult> {
  // The SDK silently uses the cloud when window.LanguageModel is absent, even in ONLY_ON_DEVICE.
  if (reflexMode === InferenceMode.ONLY_ON_DEVICE && !hasPromptApi()) {
    throw new Error('ONLY_ON_DEVICE selected, but this Chrome has no built-in Prompt API (Gemini Nano). See README > Chrome flags.');
  }
  const model = (reflexModels[kind] ??= buildReflex(kind, reflexMode));
  return timed(model, 'reflex', parts, signal);
}

/** ☁️ Run a brain job. Text only, by construction: the signature accepts no image parts. */
export async function runBrain(job: BrainJob, prompt: string, signal?: AbortSignal): Promise<AIResult> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) throw new BrainOfflineError();
  const model = (brainModels[job] ??= buildBrain(job));
  try {
    return await timed(model, 'brain', [prompt], signal);
  } catch (e) {
    if (signal?.aborted) throw e;
    if (!navigator.onLine || /fetch|network/i.test((e as Error)?.message ?? '')) throw new BrainOfflineError();
    throw e;
  }
}

export class BrainOfflineError extends Error {
  constructor() {
    super('Brain offline, reflexes still working');
  }
}

type Availability = 'available' | 'downloadable' | 'downloading' | 'unavailable' | 'no-api';

/** Ask Chrome directly whether Nano can handle text / image prompts (for Settings + privacy notice). */
export async function onDeviceAvailability(): Promise<{ text: Availability; image: Availability }> {
  const LM = (window as unknown as { LanguageModel?: { availability(o: unknown): Promise<Availability> } }).LanguageModel;
  if (!LM) return { text: 'no-api', image: 'no-api' };
  const check = async (inputs: unknown[]) => {
    try {
      return await LM.availability({ expectedInputs: inputs, expectedOutputs: [TEXT_EN] });
    } catch {
      return 'unavailable' as Availability;
    }
  };
  return { text: await check([TEXT_EN]), image: await check([TEXT_EN, { type: 'image' }]) };
}

/** Trigger the Gemini Nano download (must be called from a user click). */
export async function downloadOnDeviceModel(kind: ReflexKind, onProgress: (p: number) => void) {
  await (reflexModels[kind] ??= buildReflex(kind, reflexMode)).initializeDeviceModel(onProgress);
}
