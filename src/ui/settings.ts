import { AI } from '../config';
import { InferenceMode, Mode } from '../firebase';

export interface Settings {
  mode: Mode;
  mock: boolean;
  hardware: 'serial' | 'ble';
  threshold: number;
  askCloudWhenUnsure: boolean;
}

const KEY = 'gripsense.settings.v1';
const DEFAULTS: Settings = {
  mode: InferenceMode.PREFER_ON_DEVICE,
  mock: true, // safe default: first run never talks to real hardware
  hardware: 'serial',
  threshold: AI.defaultConfidenceThreshold,
  askCloudWhenUnsure: true,
};

export function loadSettings(): Settings {
  try {
    const s = { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) || '{}') } as Settings;
    if (!Object.values(InferenceMode).includes(s.mode)) s.mode = DEFAULTS.mode;
    // Never allow auto-move below the 0.6 safety floor.
    if (!(s.threshold >= 0.6 && s.threshold <= 1)) s.threshold = DEFAULTS.threshold;
    return s;
  } catch {
    return { ...DEFAULTS };
  }
}

export function saveSettings(s: Settings) {
  localStorage.setItem(KEY, JSON.stringify(s));
}
