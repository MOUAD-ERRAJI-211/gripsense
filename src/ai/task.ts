import { GRIPS, GRIP_INFO } from '../config';
import { MAX_TASK_STEPS } from './validate';

const gripList = GRIPS.map((g) => `- ${g}: ${GRIP_INFO[g].useFor}`).join('\n');

/**
 * Multi-step task assistant (CLOUD ONLY: planning needs a bigger model than Gemini Nano).
 * The plan is a list of grips the USER steps through by tapping "Next"; nothing runs automatically.
 */
export function taskParts(request: string): string[] {
  return [`You help a person using a one-handed prosthetic hand (the other hand may be unavailable).
Break the task into at most ${MAX_TASK_STEPS} steps. Each step is ONE hand grip plus a short instruction
(max 12 words) telling the person what to do with the hand in that grip.
Available grips:
${gripList}
Always end with OPEN if the hand should release the object.
Task: "${request.replace(/"/g, "'").slice(0, 200)}"
Reply ONLY with JSON: {"goal": short string, "steps": [{"grip": one of [${GRIPS.join(', ')}], "description": string}]}.`];
}
