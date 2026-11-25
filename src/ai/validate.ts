import { Grip, GRIPS } from '../config';

export interface VisionSuggestion {
  object: string;
  grip: Grip;
  confidence: number;
  reason: string;
}
export interface VoiceSuggestion {
  command: Grip | 'STOP' | 'NONE';
  confidence: number;
  reason: string;
}

/** Extract a JSON object from model text (tolerates ```json fences or leading prose). */
function parseJsonObject(text: string): Record<string, unknown> | null {
  const cleaned = text.replace(/```(?:json)?/gi, '').trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try {
    const v = JSON.parse(cleaned.slice(start, end + 1));
    return v && typeof v === 'object' && !Array.isArray(v) ? v : null;
  } catch {
    return null;
  }
}

const str = (v: unknown, max = 120) => (typeof v === 'string' ? v.slice(0, max) : '');
const conf = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1 ? v : null);

/** Returns a suggestion, or an error string explaining why the response is invalid. */
export function validateVision(text: string): VisionSuggestion | string {
  const o = parseJsonObject(text);
  if (!o) return 'Response was not valid JSON';
  const grip = typeof o.grip === 'string' ? o.grip.toUpperCase().trim() : '';
  if (!(GRIPS as readonly string[]).includes(grip)) return `Unknown grip "${String(o.grip)}"`;
  const c = conf(o.confidence);
  if (c === null) return 'Missing or invalid confidence';
  return { object: str(o.object) || 'unknown object', grip: grip as Grip, confidence: c, reason: str(o.reason, 200) };
}

export function validateVoice(text: string): VoiceSuggestion | string {
  const o = parseJsonObject(text);
  if (!o) return 'Response was not valid JSON';
  const cmd = typeof o.command === 'string' ? o.command.toUpperCase().trim() : '';
  if (![...GRIPS, 'STOP', 'NONE'].includes(cmd)) return `Unknown command "${String(o.command)}"`;
  const c = conf(o.confidence);
  if (c === null) return 'Missing or invalid confidence';
  return { command: cmd as VoiceSuggestion['command'], confidence: c, reason: str(o.reason, 200) };
}

export interface TaskStep { grip: Grip; description: string }
export interface TaskPlan { goal: string; steps: TaskStep[] }
export const MAX_TASK_STEPS = 8;

/** Every step must use a configured grip; 1..MAX_TASK_STEPS steps. One bad step rejects the whole plan. */
export function validateTask(text: string): TaskPlan | string {
  const o = parseJsonObject(text);
  if (!o) return 'Response was not valid JSON';
  if (!Array.isArray(o.steps) || o.steps.length === 0) return 'No steps';
  if (o.steps.length > MAX_TASK_STEPS) return `Too many steps (${o.steps.length} > ${MAX_TASK_STEPS})`;
  const steps: TaskStep[] = [];
  for (const [i, st] of o.steps.entries()) {
    const grip = st && typeof st.grip === 'string' ? st.grip.toUpperCase().trim() : '';
    if (!(GRIPS as readonly string[]).includes(grip)) return `Step ${i + 1}: unknown grip "${String(st?.grip)}"`;
    steps.push({ grip: grip as Grip, description: str(st.description, 140) || grip });
  }
  return { goal: str(o.goal, 120) || 'Task', steps };
}
