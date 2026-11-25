/**
 * ☁️ BRAIN prompts (cloud only, TEXT only: no function here takes an image).
 * The brain never moves the arm. Its answers become cards, plans or rules the user acts on.
 */
import { GRIPS, GRIP_INFO, Grip } from '../config';
import wiringGuide from '../../WIRING.md?raw';
import { MAX_TASK_STEPS, MAX_RULES } from './validate';
import { rulesBlock } from './rulesText';
import type { UsageStats } from './memory';

const gripList = GRIPS.map((g) => `- ${g}: ${GRIP_INFO[g].useFor}`).join('\n');
const q = (s: string, n = 300) => s.replace(/"/g, "'").slice(0, n);

/** B. Parallel second look at the reflex's choice, from the TEXT description only. */
export function checkPrompt(object: string, description: string, localGrip: Grip, rules: string[]): string {
  return `You are the planning brain of a prosthetic hand. A fast local vision model (you cannot see the image)
reported this object and already started moving the hand:
Object: "${q(object, 80)}"
Description: "${q(description)}"
Chosen grip: ${localGrip}
Available grips:
${gripList}
${rulesBlock(rules)}Think about weight, fragility, slipperiness, size and how the object will be used.
If the chosen grip is fine, set agree=true and betterGrip="NONE".
If another grip is clearly better, set agree=false and betterGrip to it.
"advice": at most 15 words of practical advice (e.g. "Heavy when full: support the base"), or "" if none.
Reply ONLY with JSON: {"agree": boolean, "betterGrip": one of [${[...GRIPS, 'NONE'].join(', ')}], "advice": string}.`;
}

/** C. Multi-step task plan. Uses the latest local object description if there is one. */
export function taskPrompt(request: string, latestObject: string | null, rules: string[]): string {
  return `You are the planning brain of a prosthetic hand used by a person who may have only this one hand available.
Break the task into at most ${MAX_TASK_STEPS} steps. Each step is ONE grip plus a short instruction (max 12 words)
saying what to do with the hand in that grip. The person taps "Next" to run each step.
Available grips:
${gripList}
${rulesBlock(rules)}${latestObject ? `The hand's camera most recently saw: "${q(latestObject)}"\n` : ''}Always end with OPEN if the hand should release an object.
Task: "${q(request, 200)}"
Reply ONLY with JSON: {"goal": short string, "steps": [{"grip": one of [${GRIPS.join(', ')}], "instruction": string}]}.`;
}

/** D. Learn personal rules from the TEXT usage log. */
export function learnPrompt(lines: string[], current: string[], rejected: string[]): string {
  return `You improve the local reflex model of a prosthetic hand for ONE user. Below is their usage log
(object or phrase, the local grip, the brain's suggestion, and what the user finally chose; "correction" means
the user manually changed the grip, which is the strongest signal).
Write up to ${MAX_RULES} short personal rules (max 100 characters each) about which grip this user prefers for which objects,
e.g. "Prefer TRIPOD for pens and pencils". Every rule must name one of: ${GRIPS.join(', ')}.
Only write rules supported by the log (at least one correction or a repeated choice). Merge with the current rules;
drop current rules the log contradicts.
Current rules: ${current.length ? current.map((r) => `"${q(r, 120)}"`).join('; ') : 'none'}
Never suggest these rules (the user deleted them): ${rejected.length ? rejected.map((r) => `"${q(r, 120)}"`).join('; ') : 'none'}
Usage log (oldest first):
${lines.join('\n')}
Reply ONLY with JSON: {"rules": [string]}.`;
}

/** E. Weekly therapist report. Exact counts are computed locally and given to the model. */
export function reportPrompt(stats: UsageStats, lines: string[]): string {
  return `Write a short weekly usage summary (max 200 words, plain text, English) for the occupational therapist of a person
who uses a 3D-printed prosthetic hand with AI grip selection. Use ONLY the facts below. No medical diagnosis.
Include: how much the hand was used, which grips, how often the user corrected the AI, common objects, and 1-3 practical
suggestions for the next therapy session.
Exact statistics (last 7 days): ${JSON.stringify(stats)}
Log lines:
${lines.slice(-80).join('\n')}
Reply ONLY with JSON: {"report": string}.`;
}

/** E. Hardware troubleshooting, grounded in this repo's WIRING.md. */
export function helpPrompt(problem: string): string {
  return `You help a maker troubleshoot their 3D-printed prosthetic hand (Arduino Uno, HC-05, 5 MG996R-class servos, InMoov tendons).
Use the wiring and calibration guide below. Give at most 8 short, concrete, ordered steps, starting with the most likely cause.
Mention serial commands (e.g. F:1:95, ANGLES, STOP) where useful. "safety": one sentence of safety advice (power off before rewiring etc.).
Problem: "${q(problem, 300)}"
--- WIRING.md ---
${wiringGuide.slice(0, 12000)}
--- end ---
Reply ONLY with JSON: {"steps": [string], "safety": string}.`;
}
