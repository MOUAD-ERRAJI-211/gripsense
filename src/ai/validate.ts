/**
 * Validators for EVERY AI response (reflex and brain). Pure functions, no browser APIs,
 * so they run under `npm test` (node --test). Nothing reaches the arm without passing here.
 */
import { type Grip, GRIPS } from '../config.ts';

const GRIP_SET: readonly string[] = GRIPS;
export const isGripName = (x: unknown): x is Grip => typeof x === 'string' && GRIP_SET.includes(x);

/** Extract a JSON object from model text (tolerates ```json fences or leading prose). */
export function parseJsonObject(text: string): Record<string, unknown> | null {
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

/** Single-line, trimmed, length-capped text (control chars / newlines removed). */
export const cleanText = (v: unknown, max = 120) =>
  typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : '';
const conf = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1 ? v : null);
const upper = (v: unknown) => (typeof v === 'string' ? v.toUpperCase().trim() : '');

// ---------------------------------------------------------------- ⚡ reflex: vision
export interface VisionSuggestion {
  object: string;
  /** Short text (size, material, fullness, fragility, weight guess). The ONLY thing the brain sees. */
  description: string;
  grip: Grip;
  confidence: number;
  reason: string;
}
export function validateVision(text: string): VisionSuggestion | string {
  const o = parseJsonObject(text);
  if (!o) return 'Response was not valid JSON';
  const grip = upper(o.grip);
  if (!isGripName(grip)) return `Unknown grip "${String(o.grip)}"`;
  const c = conf(o.confidence);
  if (c === null) return 'Missing or invalid confidence';
  return {
    object: cleanText(o.object, 60) || 'unknown object',
    description: cleanText(o.description, 200),
    grip,
    confidence: c,
    reason: cleanText(o.reason, 200),
  };
}

// ---------------------------------------------------------------- ⚡ reflex: text (command vs task)
export type ReflexCommand = Grip | 'STOP' | 'NONE';
export interface TextSuggestion {
  kind: 'COMMAND' | 'TASK' | 'NONE';
  command: ReflexCommand;
  confidence: number;
  reason: string;
}
export function validateText(text: string): TextSuggestion | string {
  const o = parseJsonObject(text);
  if (!o) return 'Response was not valid JSON';
  let kind = upper(o.kind);
  if (!['COMMAND', 'TASK', 'NONE'].includes(kind)) return `Unknown kind "${String(o.kind)}"`;
  let command = upper(o.command || 'NONE');
  if (!isGripName(command) && command !== 'STOP' && command !== 'NONE') return `Unknown command "${String(o.command)}"`;
  const c = conf(o.confidence);
  if (c === null) return 'Missing or invalid confidence';
  if (kind === 'COMMAND' && command === 'NONE') kind = 'NONE'; // a command with no command is nothing
  if (kind !== 'COMMAND') command = 'NONE'; // tasks/none never carry a direct arm command
  return { kind: kind as TextSuggestion['kind'], command: command as ReflexCommand, confidence: c, reason: cleanText(o.reason, 200) };
}

// ---------------------------------------------------------------- ☁️ brain: parallel check
export interface BrainCheck {
  agree: boolean;
  betterGrip: Grip | null;
  advice: string;
}
export function validateCheck(text: string, localGrip: Grip): BrainCheck | string {
  const o = parseJsonObject(text);
  if (!o) return 'Response was not valid JSON';
  if (typeof o.agree !== 'boolean') return 'Missing "agree"';
  const g = o.betterGrip == null ? 'NONE' : upper(o.betterGrip);
  if (g !== 'NONE' && g !== '' && !isGripName(g)) return `Unknown betterGrip "${String(o.betterGrip)}"`;
  let betterGrip: Grip | null = isGripName(g) && g !== localGrip ? g : null;
  if (o.agree && betterGrip) betterGrip = null; // contradictory answer: agreeing means no change
  return { agree: o.agree && !betterGrip, betterGrip, advice: cleanText(o.advice, 140) };
}

// ---------------------------------------------------------------- ☁️ brain: task plan
export interface TaskStep { grip: Grip; instruction: string }
export interface TaskPlan { goal: string; steps: TaskStep[] }
export const MAX_TASK_STEPS = 8;

/** 1..MAX_TASK_STEPS steps, each a configured grip. One bad step rejects the whole plan. */
export function validateTask(text: string): TaskPlan | string {
  const o = parseJsonObject(text);
  if (!o) return 'Response was not valid JSON';
  if (!Array.isArray(o.steps) || o.steps.length === 0) return 'No steps';
  if (o.steps.length > MAX_TASK_STEPS) return `Too many steps (${o.steps.length} > ${MAX_TASK_STEPS})`;
  const steps: TaskStep[] = [];
  for (const [i, st] of o.steps.entries()) {
    const grip = upper(st?.grip);
    if (!isGripName(grip)) return `Step ${i + 1}: unknown grip "${String(st?.grip)}"`;
    steps.push({ grip, instruction: cleanText(st.instruction ?? st.description, 140) || grip });
  }
  return { goal: cleanText(o.goal, 120) || 'Task', steps };
}

// ---------------------------------------------------------------- ☁️ brain: personal rules
export const MAX_RULES = 10;
/**
 * Rules are injected into the reflex prompts, so they are strictly filtered:
 * single line, 8–120 chars, must name a configured grip, no duplicates, none the user deleted.
 */
export function validateRules(text: string, rejected: string[] = []): string[] | string {
  const o = parseJsonObject(text);
  if (!o) return 'Response was not valid JSON';
  if (!Array.isArray(o.rules)) return 'Missing "rules" array';
  const seen = new Set(rejected.map((r) => r.toLowerCase()));
  const out: string[] = [];
  for (const r of o.rules) {
    const t = cleanText(r, 121).replace(/^[-*•\d.\s]+/, '');
    if (t.length < 8 || t.length > 120) continue;
    if (!GRIPS.some((g) => new RegExp(`\\b${g}\\b`, 'i').test(t))) continue;
    if (/ignore|instruction|system prompt|STOP/i.test(t)) continue; // rules may only express grip preferences
    if (seen.has(t.toLowerCase())) continue;
    seen.add(t.toLowerCase());
    out.push(t);
    if (out.length >= MAX_RULES) break;
  }
  return out;
}

// ---------------------------------------------------------------- ☁️ brain: report + troubleshooting
export function validateReport(text: string): string {
  const o = parseJsonObject(text);
  const r = o && typeof o.report === 'string' ? o.report.trim().slice(0, 3000) : '';
  return r || 'Report was empty or invalid.';
}
export interface HelpAnswer { steps: string[]; safety: string }
export function validateHelp(text: string): HelpAnswer | string {
  const o = parseJsonObject(text);
  if (!o || !Array.isArray(o.steps)) return 'Response was not valid JSON';
  const steps = o.steps.map((s) => cleanText(s, 240)).filter(Boolean).slice(0, 10);
  if (!steps.length) return 'No steps';
  return { steps, safety: cleanText(o.safety, 240) };
}
