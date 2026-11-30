// Self-hosted fonts (OFL), bundled by Vite: no external requests.
import '@fontsource/instrument-serif/400.css';
import '@fontsource/instrument-serif/400-italic.css';
import '@fontsource-variable/instrument-sans';
import '@fontsource-variable/jetbrains-mono';
import './style.css';
import { GRIPS, GRIP_INFO, Grip } from './config';
import { Arm, isGrip } from './arm/arm';
import { createHand, gripIcon } from './ui/hand';
import { createNerve } from './ui/nerve';
import { createWave } from './ui/wave';
import { createLog, makeBadge } from './ui/log';
import { loadSettings, saveSettings } from './ui/settings';
import {
  firebaseConfigured, aiDisabledReason, setReflexMode, Mode, hasPromptApi, onDeviceAvailability, downloadOnDeviceModel,
  AIResult, runReflex, runBrain, BrainOfflineError, InferenceMode,
} from './firebase';
import { startCamera, stopCamera, captureFrame, visionParts } from './ai/vision';
import { matchLocal, reflexTextParts, listenOnce, speechSupported, tryEnableLocalSpeech } from './ai/voice';
import { checkPrompt, taskPrompt, learnPrompt, reportPrompt, helpPrompt } from './ai/brain';
import {
  validateVision, validateText, validateCheck, validateTask, validateRules, validateReport, validateHelp,
  VisionSuggestion, TaskPlan,
} from './ai/validate';
import {
  addUsage, updateUsage, loadUsage, clearUsage, noteManualGrip, formatUsageLine, usageStats, lastWeek,
  loadRules, saveRules, loadRejectedRules, deleteRule, markLearned, shouldAutoLearn,
} from './ai/memory';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

// ---------- core objects ----------
const settings = loadSettings();
setReflexMode(settings.mode);
const log = createLog($<HTMLOListElement>('log'));
const setHand = createHand($('hand'));
const nerve = createNerve($('nerve'));
const wave = createWave($('wave'));
// Favicon drawn from the same hand geometry (no logos, no external files).
($('favicon') as HTMLLinkElement).href = `data:image/svg+xml,${encodeURIComponent(
  gripIcon('POINT').replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg" style="color:#FFB547"'),
)}`;

/** Visual-only: show the current grip in the hero readout and on the grip buttons. */
function showGrip(g: Grip | 'STOP') {
  const name = $('current-grip');
  name.textContent = g === 'STOP' ? 'Stopped' : GRIP_INFO[g].label;
  name.classList.toggle('stopped', g === 'STOP');
  $('grip-meta').textContent = g === 'STOP' ? 'all fingers frozen in place' : GRIP_INFO[g].useFor;
  document.querySelectorAll<HTMLButtonElement>('#grips .grip').forEach((b) =>
    b.setAttribute('aria-pressed', String(b.dataset.grip === g)));
}

const arm = new Arm(settings.mock ? 'mock' : settings.hardware, {
  status: (s, name) => {
    const pill = $('status');
    pill.textContent = s === 'connected' ? 'Connected' : s === 'connecting' ? 'Connecting…' : 'Disconnected';
    pill.className = `pill pill-${s === 'connected' ? 'on' : s === 'connecting' ? 'wait' : 'off'}`;
    $('connect').textContent = s === 'connected' ? 'Disconnect' : 'Connect arm';
    ($('connect') as HTMLButtonElement).disabled = s === 'connecting';
    $('transport-name').textContent = name;
    updateQuickstart();
  },
  grip: (g) => {
    setHand(g);
    showGrip(g);
    if (g !== 'STOP') nerve.handMoved();
  },
  reply: (line) => ($('last-reply').textContent = line),
  log: (m, k) => log(m, k),
});
$('transport-name').textContent = arm.transportName;
setHand('OPEN');

// ---------- in-flight AI requests (ALL aborted by STOP, reflex and brain) ----------
const inflight = new Set<AbortController>();
function newRequest() {
  const c = new AbortController();
  inflight.add(c);
  return c;
}
const done = (c: AbortController) => inflight.delete(c);

// ---------- STOP: always visible, never goes through AI ----------
let pending: { grip: Grip; epoch: number; el: HTMLElement; usageId?: string } | null = null;
function emergencyStop(src: 'button' | 'keyboard' | 'voice-local' | 'voice-ai') {
  arm.stop(src); // 1. sent to the arm first, synchronously
  inflight.forEach((c) => c.abort()); // 2. cancel every pending reflex + brain request
  inflight.clear();
  clearPending('Cancelled by STOP');
  document.querySelectorAll('.brain-card button').forEach((b) => b.remove()); // 3. no stale "Apply"
  abortTask('Aborted by STOP');
  nerve.stop(); // visual only
  $('cam-panel').classList.remove('analyzing');
}
$('stop').addEventListener('pointerdown', (e) => { e.preventDefault(); emergencyStop('button'); });
$('stop').addEventListener('click', (e) => { if (e.detail === 0) emergencyStop('button'); });
const isTyping = () => {
  const a = document.activeElement;
  return (a instanceof HTMLInputElement && (a.type === 'text' || a.type === 'search')) || a instanceof HTMLTextAreaElement;
};
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' || (e.code === 'Space' && !isTyping())) {
    e.preventDefault();
    if (!e.repeat) emergencyStop('keyboard');
  }
}, { capture: true });
window.addEventListener('keyup', (e) => { if (e.code === 'Space' && !isTyping()) e.preventDefault(); }, { capture: true });

// ---------- connection ----------
$('connect').addEventListener('click', () => (arm.isConnected() ? arm.disconnect() : arm.connect()));

// ---------- manual grips (also recorded as corrections for learning) ----------
for (const g of GRIPS) {
  const b = document.createElement('button');
  b.className = 'btn grip';
  b.dataset.grip = g;
  b.setAttribute('aria-pressed', String(g === 'OPEN'));
  b.innerHTML = `${gripIcon(g)}<span>${GRIP_INFO[g].label}</span>`;
  b.title = GRIP_INFO[g].useFor;
  b.addEventListener('click', async () => {
    if (!(await arm.sendGrip(g, 'manual'))) return;
    const c = noteManualGrip(g);
    if (c) log(`Correction recorded: ${c.object ?? `"${c.phrase}"`} → ${g} (used by "Learn from my usage")`);
  });
  $('grips').appendChild(b);
}

// ---------- rendering helpers ----------
function note(text: string, cls = 'muted') {
  const p = document.createElement('p');
  p.className = cls;
  p.textContent = text;
  return p;
}
function line(ai: AIResult | null, text: string, cls = 'attempt') {
  const p = document.createElement('p');
  p.className = cls;
  if (ai) p.appendChild(makeBadge(ai));
  p.append(ai ? ` ${text}` : text);
  return p;
}
function aiUnavailableMsg() {
  return aiDisabledReason;
}
function errText(e: unknown) {
  const m = (e as Error)?.message || String(e);
  return m.length > 220 ? m.slice(0, 220) + '…' : m;
}
const isAbort = (e: unknown) => (e as Error)?.name === 'AbortError' || /abort/i.test((e as Error)?.message ?? '');

// ---------- brain online/offline indicator ----------
function setBrainStatus(online: boolean) {
  const p = $('brain-status');
  if (!firebaseConfigured) { p.textContent = '☁️ Brain: not configured'; p.className = 'pill pill-brain-off'; return; }
  p.textContent = online ? '☁️ Brain online' : '☁️ Brain offline · reflexes still working';
  p.className = `pill ${online ? 'pill-brain-on' : 'pill-brain-off'}`;
  nerve.brainOffline(!online);
}
setBrainStatus(navigator.onLine);
window.addEventListener('offline', () => setBrainStatus(false));
window.addEventListener('online', () => { setBrainStatus(true); void maybeAutoLearn(); });

/** Wraps every brain call: offline / aborted / failed never break the reflexes. */
async function brain(
  job: Parameters<typeof runBrain>[0], prompt: string, epoch: number, onOffline: () => void,
): Promise<{ ai: AIResult } | null> {
  const ctl = newRequest();
  nerve.brainStart();
  try {
    const ai = await runBrain(job, prompt, ctl.signal);
    setBrainStatus(true);
    if (epoch !== arm.stopEpoch) { nerve.brainIdle(); return null; } // STOP happened: discard
    nerve.brainDone(ai);
    return { ai };
  } catch (e) {
    if (e instanceof BrainOfflineError) { setBrainStatus(false); onOffline(); return null; }
    nerve.brainIdle();
    if (isAbort(e) || epoch !== arm.stopEpoch) return null;
    throw e;
  } finally {
    done(ctl);
  }
}
const OFFLINE = 'Brain offline, reflexes still working.';

// ---------- safety gate (reflex grips) ----------
function clearPending(reason?: string) {
  if (!pending) return;
  pending.el.querySelector('.confirm')?.remove();
  if (reason) pending.el.append(note(reason));
  if (pending.usageId && reason) updateUsage(pending.usageId, { how: 'rejected' });
  pending = null;
}

/** Auto-move only if validated, confidence >= threshold and no STOP since the request started. Else confirm. */
async function actOnSuggestion(el: HTMLElement, grip: Grip, confidence: number, epoch: number, source: 'camera-ai' | 'voice-ai', usageId?: string) {
  clearPending();
  if (epoch !== arm.stopEpoch) { el.append(note('STOP was pressed while the AI was thinking. Not moving.', 'warn')); return; }
  if (confidence >= settings.threshold && arm.isConnected()) {
    if (await arm.sendGrip(grip, source, epoch) && usageId) updateUsage(usageId, { finalGrip: grip, how: 'auto' });
    return;
  }
  const why = !arm.isConnected() ? 'Arm not connected.' : `Confidence ${confidence.toFixed(2)} < ${settings.threshold.toFixed(2)}.`;
  const box = document.createElement('div');
  box.className = 'confirm';
  box.innerHTML = `<p>${why} Use <strong>${grip}</strong>?</p>`;
  const yes = Object.assign(document.createElement('button'), { className: 'btn btn-primary', textContent: `✔ Use ${grip}` });
  const no = Object.assign(document.createElement('button'), { className: 'btn', textContent: '✖ Cancel' });
  box.append(yes, no);
  el.append(box);
  pending = { grip, epoch, el, usageId };
  yes.addEventListener('click', async () => {
    const p = pending;
    pending = null;
    box.remove();
    if (p && (await arm.sendGrip(p.grip, 'confirm', p.epoch)) && p.usageId) updateUsage(p.usageId, { finalGrip: p.grip, how: 'confirmed' });
  });
  no.addEventListener('click', () => clearPending('Cancelled.'));
}

// ---------- A + B: eyes (local) → brain (cloud, text only, in parallel) ----------
const video = $<HTMLVideoElement>('video');
let camOn = false;
let lastSeen: { object: string; description: string; t: number } | null = null;

$('cam-toggle').addEventListener('click', async () => {
  try {
    if (camOn) { stopCamera(video); camOn = false; }
    else { await startCamera(video); camOn = true; }
  } catch (e) {
    log(`Camera error: ${errText(e)}`, 'error');
  }
  $('cam-toggle').textContent = camOn ? 'Stop camera' : 'Start camera';
  ($('grab') as HTMLButtonElement).disabled = !camOn;
  $('cam-panel').classList.toggle('cam-on', camOn);
  if (!camOn) $('cam-label').hidden = true;
});

/** Visual-only: draw the reflex result on top of the camera feed. */
function showCamLabel(object: string, grip: Grip, description: string) {
  const l = $('cam-label');
  l.replaceChildren();
  const o = Object.assign(document.createElement('span'), { className: 'obj', textContent: object });
  const g = Object.assign(document.createElement('span'), { className: 'grip', textContent: `→ ${grip}` });
  const d = Object.assign(document.createElement('span'), { className: 'desc', textContent: description });
  l.append(o, g, d);
  l.hidden = false;
}

const CLOUD_IMAGE_NOTICE = '☁️ On this device the camera image is processed in the cloud (no on-device Gemini Nano for images here). The brain still only ever receives text.';
async function refreshCamPrivacy() {
  const p = $('cam-privacy');
  const cloudMode = settings.mode === InferenceMode.ONLY_IN_CLOUD || settings.mode === InferenceMode.PREFER_IN_CLOUD;
  const imageLocal = hasPromptApi() && (await onDeviceAvailability()).image === 'available';
  p.textContent = CLOUD_IMAGE_NOTICE;
  p.hidden = !cloudMode && imageLocal;
}

let grabbing = false;
$('grab').addEventListener('click', async () => {
  const el = $('cam-result');
  const off = aiUnavailableMsg();
  if (off) { el.replaceChildren(note(off)); return; }
  if (grabbing) return;
  grabbing = true;
  ($('grab') as HTMLButtonElement).disabled = true;
  const epoch = arm.stopEpoch; // captured BEFORE any AI call
  const ctl = newRequest();
  el.replaceChildren(note('⚡ Reflex looking…', 'muted thinking'));
  $('cam-panel').classList.add('analyzing');
  try {
    const frame = captureFrame(video, $<HTMLCanvasElement>('canvas'));
    nerve.input('eyes');
    const ai = await runReflex('vision', visionParts(frame, loadRules()), ctl.signal);
    if (epoch !== arm.stopEpoch) { el.replaceChildren(note('STOP pressed: request cancelled. Arm NOT moved.', 'warn')); return; }
    const s = validateVision(ai.text);
    nerve.reflexDone(ai, typeof s !== 'string' && s.confidence >= settings.threshold);
    if (typeof s !== 'string') showCamLabel(s.object, s.grip, s.description);
    el.replaceChildren();
    if (ai.source === 'in_cloud') { el.append(note(CLOUD_IMAGE_NOTICE, 'notice')); $('cam-privacy').hidden = false; }
    if (typeof s === 'string') {
      el.append(line(ai, `⚠ Invalid response (${s}). Arm NOT moved.`));
      log(`Camera reflex invalid response: ${s}`, 'warn', ai);
      return;
    }
    el.append(line(ai, `${s.object} → ${s.grip} (${s.confidence.toFixed(2)}) · ${s.reason}`));
    if (s.description) el.append(note(`Seen: ${s.description}`));
    log(`Camera: ${s.object} → ${s.grip} (${s.confidence.toFixed(2)})`, 'info', ai);
    lastSeen = { object: s.object, description: s.description, t: Date.now() };
    const usage = addUsage({ source: 'camera', object: s.object, description: s.description, localGrip: s.grip, localConfidence: s.confidence });
    // ACT NOW (reflex) and REFINE IN PARALLEL (brain). Neither waits for the other.
    void actOnSuggestion(el, s.grip, s.confidence, epoch, 'camera-ai', usage.id);
    void brainCheck(el, s, epoch, usage.id);
  } catch (e) {
    nerve.reflexFailed();
    if (epoch !== arm.stopEpoch || isAbort(e)) { el.replaceChildren(note('STOP pressed: request cancelled. Arm NOT moved.', 'warn')); return; }
    el.replaceChildren(note(`Reflex error: ${errText(e)}. Arm NOT moved.`, 'warn'));
    log(`Camera reflex error: ${errText(e)}`, 'error');
  } finally {
    done(ctl);
    $('cam-panel').classList.remove('analyzing');
    grabbing = false;
    ($('grab') as HTMLButtonElement).disabled = !camOn;
  }
});

/** B. Brain double-checks the reflex's grip from the TEXT description. Never moves the arm by itself. */
async function brainCheck(el: HTMLElement, s: VisionSuggestion, epoch: number, usageId: string) {
  const card = document.createElement('div');
  card.className = 'brain-card';
  card.append(note('☁️ Brain is double-checking (text description only)…'));
  el.append(card);
  try {
    const r = await brain('check', checkPrompt(s.object, s.description, s.grip, loadRules()), epoch,
      () => card.replaceChildren(note(OFFLINE)));
    if (!r) { if (epoch !== arm.stopEpoch) card.replaceChildren(note('Brain check cancelled by STOP.')); return; }
    const c = validateCheck(r.ai.text, s.grip);
    if (typeof c === 'string') {
      card.replaceChildren(line(r.ai, `⚠ Invalid brain response (${c}). Ignored.`));
      log(`Brain check invalid: ${c}`, 'warn', r.ai);
      return;
    }
    updateUsage(usageId, { brainGrip: c.betterGrip, brainAdvice: c.advice || undefined });
    if (!c.betterGrip) {
      card.replaceChildren(line(r.ai, c.advice ? `Brain: ${s.grip} is fine. ${c.advice}` : `Brain agrees: ${s.grip}.`));
      log(`Brain agrees with ${s.grip}${c.advice ? `: ${c.advice}` : ''}`, 'info', r.ai);
      nerve.adviceOut(c.advice ? 'advice' : 'agrees');
      return;
    }
    const better = c.betterGrip;
    nerve.adviceOut(`use ${better}`);
    card.replaceChildren(line(r.ai, `Brain: use ${better}${c.advice ? `: ${c.advice}` : ''}`));
    log(`Brain suggests ${better} instead of ${s.grip}${c.advice ? `: ${c.advice}` : ''}`, 'info', r.ai);
    const apply = Object.assign(document.createElement('button'), { className: 'btn btn-primary', textContent: `Apply ${better}` });
    const dismiss = Object.assign(document.createElement('button'), { className: 'btn', textContent: 'Keep ' + s.grip });
    card.append(apply, dismiss);
    apply.addEventListener('click', async () => {
      apply.remove(); dismiss.remove();
      // Explicit user tap; still refused if STOP happened since the camera request started.
      if (await arm.sendGrip(better, 'confirm', epoch)) { updateUsage(usageId, { finalGrip: better, how: 'brain' }); nerve.applied(); }
    });
    dismiss.addEventListener('click', () => { apply.remove(); dismiss.remove(); });
  } catch (e) {
    card.replaceChildren(note(`Brain error: ${errText(e)}. Reflexes unaffected.`));
    log(`Brain check error: ${errText(e)}`, 'warn');
  }
}

// ---------- C: voice/text → local reflex classifies "command vs task" ----------
async function handleCommand(text: string, spoken: boolean) {
  const el = $('voice-result');
  text = text.trim();
  if (!text) return;
  const src = spoken ? 'voice' : 'text';
  const local = matchLocal(text);
  if (local) {
    el.replaceChildren(note(`"${text}" → ${local}`, 'big-ish'), note('Matched locally (no AI).'));
    if (local === 'STOP') emergencyStop('voice-local');
    else await arm.sendGrip(local, 'voice-local');
    return;
  }
  const off = aiUnavailableMsg();
  if (off) { el.replaceChildren(note(`"${text}"`, 'big-ish'), note(off)); return; }
  const epoch = arm.stopEpoch;
  const ctl = newRequest();
  el.replaceChildren(note(`"${text}"`, 'big-ish'), note('⚡ Reflex thinking…', 'muted thinking'));
  try {
    nerve.input('voice');
    const ai = await runReflex('text', reflexTextParts(text, loadRules()), ctl.signal);
    el.querySelector('.thinking')?.remove();
    if (epoch !== arm.stopEpoch) { el.append(note('STOP pressed: request cancelled. Arm NOT moved.', 'warn')); return; }
    const s = validateText(ai.text);
    nerve.reflexDone(ai, typeof s !== 'string' && s.kind === 'COMMAND' && isGrip(s.command) && s.confidence >= settings.threshold);
    if (typeof s === 'string') {
      el.append(line(ai, `⚠ Invalid response (${s}). Arm NOT moved.`));
      log(`${src} reflex invalid: ${s}`, 'warn', ai);
      return;
    }
    el.append(line(ai, `${s.kind === 'TASK' ? 'Task → asking the brain to plan' : s.command} (${s.confidence.toFixed(2)}) · ${s.reason}`));
    log(`${spoken ? 'Voice' : 'Text'} "${text}" → ${s.kind === 'TASK' ? 'TASK' : s.command}`, 'info', ai);
    if (s.kind === 'TASK') return void planTask(text, epoch);
    if (s.command === 'STOP') return emergencyStop('voice-ai');
    if (s.command === 'NONE') { el.append(note('Not a hand command. Nothing sent.')); return; }
    if (isGrip(s.command)) {
      const usage = addUsage({ source: src, phrase: text, localGrip: s.command, localConfidence: s.confidence });
      await actOnSuggestion(el, s.command, s.confidence, epoch, 'voice-ai', usage.id);
    }
  } catch (e) {
    el.querySelector('.thinking')?.remove();
    nerve.reflexFailed();
    if (epoch !== arm.stopEpoch || isAbort(e)) { el.append(note('STOP pressed: request cancelled. Arm NOT moved.', 'warn')); return; }
    el.append(note(`Reflex error: ${errText(e)}. Arm NOT moved.`, 'warn'));
    log(`${src} reflex error: ${errText(e)}`, 'error');
  } finally {
    done(ctl);
  }
}

let stopListening: (() => void) | null = null;
$('mic').addEventListener('click', () => {
  if (stopListening) { stopListening(); return; }
  const mic = $('mic');
  mic.classList.add('listening');
  mic.setAttribute('aria-label', 'Listening… tap to stop');
  void wave.start();
  stopListening = listenOnce(
    (t) => void handleCommand(t, true),
    (err) => {
      stopListening = null;
      mic.classList.remove('listening');
      mic.setAttribute('aria-label', 'Speak a command');
      wave.stop();
      if (err && err !== 'no-speech' && err !== 'aborted') {
        log(`Speech error: ${err}${err === 'network' ? ' (speech recognition needs internet — type the command instead)' : ''}`, 'warn');
      }
    },
  );
});
$('text-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const input = $<HTMLInputElement>('text-cmd');
  void handleCommand(input.value, false);
  input.value = '';
});

// ---------- C: brain plans tasks, user taps each step ----------
let task: { plan: TaskPlan; next: number; epoch: number } | null = null;

function renderTask() {
  const ol = $<HTMLOListElement>('task-steps');
  ol.innerHTML = '';
  $('task-actions').hidden = !task;
  if (!task) return;
  task.plan.steps.forEach((st, i) => {
    const li = document.createElement('li');
    li.textContent = `${st.grip} · ${st.instruction}`;
    if (i < task!.next) li.className = 'done';
    if (i === task!.next) li.className = 'current';
    ol.appendChild(li);
  });
  const finished = task.next >= task.plan.steps.length;
  ($('task-next') as HTMLButtonElement).disabled = finished;
  $('task-next').textContent = finished ? '✔ Done' : `▶ Step ${task.next + 1}: ${task.plan.steps[task.next].grip}`;
}
function abortTask(reason: string) {
  if (!task) return;
  task = null;
  renderTask();
  $('task-result').append(note(reason, 'warn'));
}

async function planTask(request: string, epoch: number) {
  const el = $('task-result');
  $('task-card').hidden = false;
  task = null;
  renderTask();
  const seen = lastSeen && Date.now() - lastSeen.t < 10 * 60_000 ? `${lastSeen.object}: ${lastSeen.description}` : null;
  el.replaceChildren(note(`"${request}"`, 'big-ish'), note(`☁️ Brain planning…${seen ? ` (using what the camera saw: ${seen})` : ''}`));
  try {
    const r = await brain('task', taskPrompt(request, seen, loadRules()), epoch,
      () => el.replaceChildren(note(`"${request}"`, 'big-ish'), note(`${OFFLINE} Tasks need the brain; single grips still work.`, 'warn')));
    if (!r) { if (epoch !== arm.stopEpoch) el.append(note('Planning cancelled by STOP.', 'warn')); return; }
    const plan = validateTask(r.ai.text);
    if (typeof plan === 'string') {
      el.replaceChildren(line(r.ai, `⚠ Invalid plan (${plan}). Nothing will run.`));
      log(`Task plan invalid: ${plan}`, 'warn', r.ai);
      return;
    }
    el.replaceChildren(line(r.ai, plan.goal), note(`${plan.steps.length} steps. Tap "Next" to run each one. STOP aborts.`));
    log(`Task planned: ${plan.goal} (${plan.steps.length} steps)`, 'info', r.ai);
    nerve.adviceOut(`plan · ${plan.steps.length} steps`);
    task = { plan, next: 0, epoch };
    renderTask();
  } catch (e) {
    el.append(note(`Planning failed: ${errText(e)}`, 'warn'));
    log(`Task planning error: ${errText(e)}`, 'error');
  }
}

$('task-next').addEventListener('click', async () => {
  if (!task || task.next >= task.plan.steps.length) return;
  const t = task;
  // Explicit user tap per step; refused if STOP happened since the plan was requested.
  if (await arm.sendGrip(t.plan.steps[t.next].grip, 'task', t.epoch)) {
    if (task === t) { t.next++; renderTask(); }
  }
});
$('task-abort').addEventListener('click', () => abortTask('Task aborted.'));

// ---------- D: cloud teaches local (personal rules) ----------
function renderRules() {
  const rules = loadRules();
  const ul = $<HTMLUListElement>('rules');
  ul.innerHTML = '';
  for (const r of rules) {
    const li = document.createElement('li');
    const del = Object.assign(document.createElement('button'), { className: 'btn btn-small', textContent: 'Delete' });
    del.setAttribute('aria-label', `Delete rule: ${r}`);
    del.addEventListener('click', () => { deleteRule(r); renderRules(); log(`Rule deleted: ${r}`); });
    li.append(r, del);
    ul.appendChild(li);
  }
  const msg = rules.length ? `Local AI improved by the cloud: ${rules.length} personal rule${rules.length === 1 ? '' : 's'}` : 'No personal rules yet.';
  $('rules-status').textContent = `${msg} · usage log: ${loadUsage().length} entries`;
  const chip = $('rules-summary');
  chip.textContent = rules.length ? `🧠 ${rules.length} personal rule${rules.length === 1 ? '' : 's'}` : '';
  chip.title = msg;
}

let learning = false;
async function learn(auto: boolean) {
  const out = $('learn-result');
  if (learning) return;
  const entries = loadUsage();
  if (!entries.length) { out.textContent = 'No usage yet: grab some objects first.'; return; }
  const off = aiUnavailableMsg();
  if (off) { out.textContent = off; return; }
  learning = true;
  out.textContent = `☁️ Brain learning from ${entries.length} log entries (text only)…`;
  try {
    const rejected = loadRejectedRules();
    const lines = entries.slice(-100).map(formatUsageLine);
    const r = await brain('learn', learnPrompt(lines, loadRules(), rejected), arm.stopEpoch, () => (out.textContent = OFFLINE));
    if (!r) return;
    const rules = validateRules(r.ai.text, rejected);
    if (typeof rules === 'string') { out.textContent = `Invalid brain response (${rules}). Rules unchanged.`; return; }
    const before = loadRules();
    saveRules(rules);
    markLearned(entries.length);
    renderRules();
    nerve.adviceOut(`${rules.length} rules`);
    const added = rules.filter((x) => !before.includes(x)).length;
    out.textContent = `${auto ? 'Daily auto-learn: ' : ''}${rules.length} rules (${added} new).`;
    log(`${auto ? 'Auto-learn' : 'Learn'}: ${rules.length} personal rules (${added} new)`, 'info', r.ai);
  } catch (e) {
    out.textContent = `Learning failed: ${errText(e)}`;
  } finally {
    learning = false;
  }
}
async function maybeAutoLearn() {
  if (firebaseConfigured && navigator.onLine && shouldAutoLearn()) await learn(true);
}
$('learn').addEventListener('click', () => void learn(false));
$('clear-usage').addEventListener('click', () => { clearUsage(); renderRules(); log('Usage log cleared'); });

// ---------- E: brain tools (therapist report, troubleshooting) ----------
$('report-btn').addEventListener('click', async () => {
  const box = $('report-out');
  const ta = $<HTMLTextAreaElement>('report-text');
  const off = aiUnavailableMsg();
  box.hidden = false;
  if (off) { ta.value = off; return; }
  const week = lastWeek(loadUsage());
  if (!week.length) { ta.value = 'No usage in the last 7 days.'; return; }
  const stats = usageStats(week);
  ta.value = '☁️ Brain writing the report…';
  try {
    const r = await brain('report', reportPrompt(stats, week.map(formatUsageLine)), arm.stopEpoch, () => (ta.value = OFFLINE));
    if (!r) return;
    const grips = Object.entries(stats.byFinalGrip).filter(([, n]) => n).map(([g, n]) => `${g} ${n}`).join(', ');
    ta.value = `GripSense weekly report (${new Date().toLocaleDateString()})\n\n${validateReport(r.ai.text)}\n\n` +
      `--- Data (computed on the device) ---\nActions: ${stats.total}\nGrips: ${grips || 'none'}\n` +
      `User corrections: ${stats.corrections}\nBrain suggestions applied: ${stats.brainApplied}\nRejected suggestions: ${stats.rejected}\n` +
      `Top objects: ${stats.topObjects.map(([o, n]) => `${o} (${n})`).join(', ') || 'none'}\n`;
    log('Weekly report written', 'info', r.ai);
  } catch (e) {
    ta.value = `Report failed: ${errText(e)}`;
  }
});
$('report-copy').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText($<HTMLTextAreaElement>('report-text').value); log('Report copied'); }
  catch { log('Copy failed: select the text and copy manually', 'warn'); }
});
$('report-save').addEventListener('click', () => {
  const blob = new Blob([$<HTMLTextAreaElement>('report-text').value], { type: 'text/plain' });
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: `gripsense-report-${new Date().toISOString().slice(0, 10)}.txt` });
  a.click();
  URL.revokeObjectURL(a.href);
});

$('help-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const input = $<HTMLInputElement>('help-text');
  const out = $('help-out');
  const problem = input.value.trim();
  if (!problem) return;
  const off = aiUnavailableMsg();
  if (off) { out.replaceChildren(note(off)); return; }
  out.replaceChildren(note('☁️ Brain reading WIRING.md…'));
  try {
    const r = await brain('help', helpPrompt(problem), arm.stopEpoch, () => out.replaceChildren(note(OFFLINE)));
    if (!r) return;
    const h = validateHelp(r.ai.text);
    if (typeof h === 'string') { out.replaceChildren(line(r.ai, `⚠ Invalid response (${h})`)); return; }
    const ol = document.createElement('ol');
    h.steps.forEach((s) => ol.appendChild(Object.assign(document.createElement('li'), { textContent: s })));
    out.replaceChildren(line(r.ai, `"${problem}"`), ol);
    if (h.safety) out.append(note(`⚠ ${h.safety}`, 'warn'));
  } catch (err) {
    out.replaceChildren(note(`Help failed: ${errText(err)}`));
  }
});

// ---------- settings ----------
const modeSel = $<HTMLSelectElement>('mode');
const mockBox = $<HTMLInputElement>('mock');
const hwSel = $<HTMLSelectElement>('hardware');
const thr = $<HTMLInputElement>('threshold');
modeSel.value = settings.mode;
mockBox.checked = settings.mock;
hwSel.value = settings.hardware;
hwSel.disabled = settings.mock;
thr.value = String(settings.threshold);
$('threshold-out').textContent = settings.threshold.toFixed(2);

function setSettingsOpen(open: boolean) {
  $('settings').hidden = !open;
  $('settings-toggle').setAttribute('aria-expanded', String(open));
  if (open) { void refreshNano(); renderRules(); }
}
$('settings-toggle').addEventListener('click', () => setSettingsOpen(Boolean($('settings').hidden)));
$('settings-close').addEventListener('click', () => { setSettingsOpen(false); $('settings-toggle').focus(); });
modeSel.addEventListener('change', () => {
  settings.mode = modeSel.value as Mode;
  setReflexMode(settings.mode);
  saveSettings(settings);
  void refreshCamPrivacy();
  void refreshReflexChip();
  log(`Reflex inference mode: ${settings.mode}`);
});
async function applyTransport() {
  hwSel.disabled = settings.mock;
  saveSettings(settings);
  arm.stop('manual');
  await arm.setTransport(settings.mock ? 'mock' : settings.hardware);
  log(`Transport: ${arm.transportName}`);
  updateQuickstart();
}

// ---------- visual-only status: reflex availability chip + judge quick-start ----------
async function refreshReflexChip() {
  const chip = $('reflex-status');
  const cloudMode = settings.mode === InferenceMode.ONLY_IN_CLOUD || settings.mode === InferenceMode.PREFER_IN_CLOUD;
  const a = hasPromptApi() ? await onDeviceAvailability() : null;
  const local = !cloudMode && a && a.text === 'available';
  chip.className = `pill pill-reflex${local ? '' : ' is-cloud'}`;
  chip.textContent = local
    ? `⚡ Gemini Nano ready${a!.image === 'available' ? ' · vision' : ' · text'}`
    : cloudMode ? '☁️ Reflex in cloud (mode)'
      : a && (a.text === 'downloadable' || a.text === 'downloading') ? '⚡ Nano downloadable · reflex in cloud'
        : '☁️ Reflex in cloud (no Nano)';
}
const QS_KEY = 'gripsense.quickstart.dismissed';
function updateQuickstart() {
  const qs = document.getElementById('quickstart');
  if (qs) qs.hidden = !settings.mock || localStorage.getItem(QS_KEY) === '1';
}
$('quickstart-close').addEventListener('click', () => { localStorage.setItem(QS_KEY, '1'); updateQuickstart(); });
mockBox.addEventListener('change', () => { settings.mock = mockBox.checked; void applyTransport(); });
hwSel.addEventListener('change', () => { settings.hardware = hwSel.value as 'serial' | 'ble'; void applyTransport(); });
thr.addEventListener('input', () => {
  settings.threshold = Math.max(0.6, Number(thr.value));
  $('threshold-out').textContent = settings.threshold.toFixed(2);
  saveSettings(settings);
});

async function refreshNano() {
  const st = $('nano-status');
  if (!hasPromptApi()) {
    st.textContent = 'not available in this browser (e.g. Android Chrome): reflexes run in the cloud on this device.';
    return;
  }
  const a = await onDeviceAvailability();
  st.textContent = `text: ${a.text} · image: ${a.image}`;
  const dl = $<HTMLButtonElement>('nano-download');
  const kind = a.image === 'downloadable' ? 'vision' : a.text === 'downloadable' ? 'text' : null;
  dl.hidden = !kind || !firebaseConfigured;
  dl.onclick = async () => {
    if (!kind) return;
    dl.disabled = true;
    try {
      await downloadOnDeviceModel(kind, (p) => (st.textContent = `downloading… ${Math.round(p * 100)}%`));
      log('On-device model ready');
    } catch (e) {
      log(`Model download failed: ${errText(e)}`, 'error');
    }
    dl.disabled = false;
    void refreshNano();
    void refreshCamPrivacy();
  };
}

(async () => {
  $('speech-status').textContent = !speechSupported()
    ? 'not supported — use the text box'
    : (await tryEnableLocalSpeech())
      ? 'on-device speech recognition'
      : 'Chrome speech (needs internet; text box works offline)';
})();

renderRules();
void refreshCamPrivacy();
void refreshReflexChip();
updateQuickstart();
showGrip('OPEN');
setTimeout(() => void maybeAutoLearn(), 3000);
if (aiDisabledReason) log(aiDisabledReason, 'warn');
log(`Ready. ${arm.isMock ? 'Mock arm mode.' : 'Real arm mode.'} Press "Connect arm".`);
