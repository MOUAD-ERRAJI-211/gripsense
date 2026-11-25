/**
 * ============================================================================
 *  FIREBASE AI LOGIC — HYBRID INFERENCE LIVES HERE
 * ============================================================================
 *  - Firebase app + App Check (reCAPTCHA Enterprise; debug token in dev only)
 *  - getGenerativeModel(ai, { mode: InferenceMode.PREFER_ON_DEVICE, ... })
 *    -> runs on Gemini Nano in Chrome when available, otherwise cloud Gemini.
 *  - Two models on purpose:
 *      visionModel: expects text+image (camera grip selection)
 *      textModel:   expects text only  (voice / typed commands)
 *    Chrome checks availability per input type. If this Chrome's Nano cannot take
 *    images, the vision model falls back to cloud while the text model still runs on-device.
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
} from 'firebase/ai';
import { AI, GRIPS } from './config';

export { InferenceMode };
export type Mode = (typeof InferenceMode)[keyof typeof InferenceMode];

const env = import.meta.env;
const firebaseConfig = {
  apiKey: env.VITE_FIREBASE_API_KEY,
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: env.VITE_FIREBASE_APP_ID,
};

export const firebaseConfigured = Boolean(firebaseConfig.apiKey && firebaseConfig.projectId && firebaseConfig.appId);

let app: FirebaseApp | null = null;
let ai: FirebaseAI | null = null;

if (firebaseConfigured) {
  app = initializeApp(firebaseConfig);

  // --- App Check -----------------------------------------------------------
  // Dev only: debug token. `true` makes the SDK print a token in the console that you
  // register in Firebase Console > App Check > Manage debug tokens. Never enabled in production builds.
  if (env.DEV) {
    self.FIREBASE_APPCHECK_DEBUG_TOKEN = env.VITE_APPCHECK_DEBUG_TOKEN || true;
  }
  if (env.VITE_RECAPTCHA_ENTERPRISE_SITE_KEY) {
    initializeAppCheck(app, {
      provider: new ReCaptchaEnterpriseProvider(env.VITE_RECAPTCHA_ENTERPRISE_SITE_KEY),
      isTokenAutoRefreshEnabled: true,
    });
  } else {
    console.warn('[GripSense] VITE_RECAPTCHA_ENTERPRISE_SITE_KEY missing: App Check not initialized.');
  }

  // --- Firebase AI Logic (Gemini Developer API backend: free tier) ---------
  ai = getAI(app, { backend: new GoogleAIBackend() });
}

// Structured-output schemas ---------------------------------------------------
// On-device (Chrome Prompt API) takes a plain JSON Schema via `responseConstraint`.
const visionJsonSchema = {
  type: 'object',
  properties: {
    object: { type: 'string' },
    grip: { type: 'string', enum: [...GRIPS] },
    confidence: { type: 'number', minimum: 0, maximum: 1 },
    reason: { type: 'string' },
  },
  required: ['object', 'grip', 'confidence', 'reason'],
};
const voiceJsonSchema = {
  type: 'object',
  properties: {
    command: { type: 'string', enum: [...GRIPS, 'STOP', 'NONE'] },
    confidence: { type: 'number', minimum: 0, maximum: 1 },
    reason: { type: 'string' },
  },
  required: ['command', 'confidence', 'reason'],
};
const taskJsonSchema = {
  type: 'object',
  properties: {
    goal: { type: 'string' },
    steps: {
      type: 'array',
      minItems: 1,
      maxItems: 8,
      items: {
        type: 'object',
        properties: { grip: { type: 'string', enum: [...GRIPS] }, description: { type: 'string' } },
        required: ['grip', 'description'],
      },
    },
  },
  required: ['goal', 'steps'],
};
// Cloud Gemini takes the SDK's Schema builder via generationConfig.responseSchema.
const visionCloudSchema = Schema.object({
  properties: {
    object: Schema.string(),
    grip: Schema.enumString({ enum: [...GRIPS] }),
    confidence: Schema.number(),
    reason: Schema.string(),
  },
});
const voiceCloudSchema = Schema.object({
  properties: {
    command: Schema.enumString({ enum: [...GRIPS, 'STOP', 'NONE'] }),
    confidence: Schema.number(),
    reason: Schema.string(),
  },
});

const taskCloudSchema = Schema.object({
  properties: {
    goal: Schema.string(),
    steps: Schema.array({
      items: Schema.object({
        properties: { grip: Schema.enumString({ enum: [...GRIPS] }), description: Schema.string() },
      }),
    }),
  },
});

const TEXT_EN: LanguageModelExpected = { type: 'text', languages: ['en'] };

export type ModelKind = 'vision' | 'text' | 'task';

function buildModel(kind: ModelKind, mode: Mode): GenerativeModel {
  if (!ai) throw new Error('Firebase is not configured (see .env.example).');
  const vision = kind === 'vision';
  const jsonSchema = kind === 'vision' ? visionJsonSchema : kind === 'text' ? voiceJsonSchema : taskJsonSchema;
  const cloudSchema = kind === 'vision' ? visionCloudSchema : kind === 'text' ? voiceCloudSchema : taskCloudSchema;
  // >>> THE HYBRID CALL <<<
  return getGenerativeModel(ai, {
    mode, // InferenceMode.PREFER_ON_DEVICE by default (user can change it in Settings)
    onDeviceParams: {
      createOptions: {
        expectedInputs: vision ? [TEXT_EN, { type: 'image' }] : [TEXT_EN],
        expectedOutputs: [TEXT_EN],
      },
      promptOptions: { responseConstraint: jsonSchema },
    },
    inCloudParams: {
      model: AI.cloudModel, // always explicit
      generationConfig: {
        temperature: 0.2,
        responseMimeType: 'application/json',
        responseSchema: cloudSchema,
      },
    },
  });
}

let currentMode: Mode = InferenceMode.PREFER_ON_DEVICE;
let models: Partial<Record<ModelKind, GenerativeModel>> = {};
/** Separate ONLY_IN_CLOUD models: used for the "second opinion" and the cloud-only task assistant. */
const cloudModels: Partial<Record<ModelKind, GenerativeModel>> = {};

export function setInferenceMode(mode: Mode) {
  currentMode = mode;
  models = {}; // rebuilt lazily
}
export function getInferenceMode() {
  return currentMode;
}
function getModel(kind: ModelKind, cloudOnly: boolean) {
  if (cloudOnly) return (cloudModels[kind] ??= buildModel(kind, InferenceMode.ONLY_IN_CLOUD));
  return (models[kind] ??= buildModel(kind, currentMode));
}

/** True if this browser exposes Chrome's built-in Prompt API (Gemini Nano). */
export function hasPromptApi() {
  return typeof window !== 'undefined' && 'LanguageModel' in window;
}

export interface AIResult {
  text: string;
  source: 'on_device' | 'in_cloud';
  ms: number;
}

/**
 * Run a prompt and report where it actually ran + latency.
 *  - default: hybrid model using the mode chosen in Settings (PREFER_ON_DEVICE by default)
 *  - cloudOnly: ONLY_IN_CLOUD model (second opinion / task assistant)
 *  - signal: AbortSignal. STOP aborts cloud HTTP requests. (On-device prompts can't be aborted
 *    through the SDK, so callers ALSO check the stop epoch before using any result.)
 */
export async function runHybrid(
  kind: ModelKind,
  parts: (string | Part)[],
  opts: { cloudOnly?: boolean; signal?: AbortSignal } = {},
): Promise<AIResult> {
  // The SDK silently uses the cloud when window.LanguageModel is absent, even in ONLY_ON_DEVICE.
  // Make that mode honest for the demo.
  if (!opts.cloudOnly && currentMode === InferenceMode.ONLY_ON_DEVICE && !hasPromptApi()) {
    throw new Error('ONLY_ON_DEVICE selected, but this Chrome has no built-in Prompt API (Gemini Nano). See README > Chrome flags.');
  }
  const model = getModel(kind, !!opts.cloudOnly);
  const t0 = performance.now();
  const result = await model.generateContent(parts, opts.signal ? { signal: opts.signal } : undefined);
  const ms = Math.round(performance.now() - t0);
  return {
    text: result.response.text(),
    source: result.response.inferenceSource === 'on_device' ? 'on_device' : 'in_cloud',
    ms,
  };
}

type Availability = 'available' | 'downloadable' | 'downloading' | 'unavailable' | 'no-api';

/** Ask Chrome directly whether Nano can handle text / image prompts (for the Settings page). */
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
export async function downloadOnDeviceModel(kind: 'vision' | 'text', onProgress: (p: number) => void) {
  await getModel(kind, false).initializeDeviceModel(onProgress);
}
