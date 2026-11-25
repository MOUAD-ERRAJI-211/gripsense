import './style.css';
import { GRIPS, GRIP_INFO, Grip } from './config';
import { Arm, isGrip } from './arm/arm';
import { createHand } from './ui/hand';
import { createLog, makeBadge } from './ui/log';
import { loadSettings, saveSettings } from './ui/settings';
import {
  firebaseConfigured, setInferenceMode, Mode, hasPromptApi, onDeviceAvailability, downloadOnDeviceModel, AIResult, runHybrid,
} from './firebase';
import { startCamera, stopCamera, captureFrame, visionParts } from './ai/vision';
import { matchLocal, voiceParts, listenOnce, speechSupported, tryEnableLocalSpeech } from './ai/voice';
import { taskParts } from './ai/task';
import { validateVision, validateVoice, validateTask, VisionSuggestion, VoiceSuggestion, TaskPlan } from './ai/validate';
import { askWithSecondOpinion, Attempt } from './ai/escalate';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

// ---------- core objects ----------
const settings = loadSettings();
setInferenceMode(settings.mode);
const log = createLog($<HTMLOListElement>('log'));
const setHand = createHand($('hand'));

const arm = new Arm(settings.mock ? 'mock' : settings.hardware, {
  status: (s, name) => {
    const pill = $('status');
    pill.textContent = s === 'connected' ? 'Connected' : s === 'connecting' ? 'Connecting…' : 'Disconnected';
    pill.className = `pill pill-${s === 'connected' ? 'on' : s === 'connecting' ? 'wait' : 'off'}`;
    $('connect').textContent = s === 'connected' ? 'Disconnect' : 'Connect arm';
    ($('connect') as HTMLButtonElement).disabled = s === 'connecting';
    $('transport-name').textContent = `· ${name}`;
  },
  grip: (g) => {
    setHand(g);
    $('current-grip').textContent = g === 'STOP' ? '■ STOPPED' : `${GRIP_INFO[g].emoji} ${g}`;
  },
  reply: (line) => ($('last-reply').textContent = line),
  log: (m, k) => log(m, k),
});
$('transport-name').textContent = `· ${arm.transportName}`;
setHand('OPEN');

// ---------- in-flight AI requests (aborted by STOP) ----------
const inflight = new Set<AbortController>();
function newRequest() {
  const c = new AbortController();
  inflight.add(c);
  return c;
}

// ---------- STOP (feature 2): always visible, never goes through AI ----------
let pending: { grip: Grip; epoch: number; el: HTMLElement } | null = null;
function emergencyStop(src: 'button' | 'keyboard' | 'voice-local' | 'voice-ai') {
  arm.stop(src); // 1. sent to the arm first, synchronously
  inflight.forEach((c) => c.abort()); // 2. cancel cloud requests (incl. second opinions)
  inflight.clear();
  clearPending('Cancelled by STOP');
  abortTask('Aborted by STOP');
}
$('stop').addEventListener('pointerdown', (e) => { e.preventDefault(); emergencyStop('button'); }); // fires faster than click
$('stop').addEventListener('click', (e) => { if (e.detail === 0) emergencyStop('button'); }); // keyboard/AT activation
const isTyping = () => {
  const a = document.activeElement;
  return (a instanceof HTMLInputElement && (a.type === 'text' || a.type === 'search')) || a instanceof HTMLTextAreaElement;
};
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' || (e.code === 'Space' && !isTyping())) {
    e.preventDefault(); // also stops Space from "clicking" a focused grip button
    if (!e.repeat) emergencyStop('keyboard');
  }
}, { capture: true });
window.addEventListener('keyup', (e) => { if (e.code === 'Space' && !isTyping()) e.preventDefault(); }, { capture: true });

// ---------- connection (feature 1) ----------
$('connect').addEventListener('click', () => (arm.isConnected() ? arm.disconnect() : arm.connect()));

// ---------- manual grips (feature 3) ----------
for (const g of GRIPS) {
  const b = document.createElement('button');
  b.className = 'btn grip';
  b.innerHTML = `<span class="emoji" aria-hidden="true">${GRIP_INFO[g].emoji}</span>${GRIP_INFO[g].label}`;
  b.title = GRIP_INFO[g].useFor;
  b.addEventListener('click', () => arm.sendGrip(g, 'manual'));
  $('grips').appendChild(b);
}

// ---------- shared rendering helpers ----------
function note(text: string, cls = 'muted') {
  const p = document.createElement('p');
  p.className = cls;
  p.textContent = text;
  return p;
}
function setResult(el: HTMLElement, lines: string[], ai?: AIResult) {
  el.innerHTML = '';
  if (ai) el.appendChild(makeBadge(ai));
  lines.forEach((l, i) => el.appendChild(note(l, i === 0 ? 'big-ish' : 'muted')));
}
/** One line per AI attempt: badge + answer (+ "second opinion" label). */
function addAttempt<T>(el: HTMLElement, a: Attempt<T>, describe: (s: T) => string) {
  const p = document.createElement('p');
  p.className = 'attempt';
  p.appendChild(makeBadge(a.ai));
  const label = a.secondOpinion ? 'Second opinion: ' : '';
  p.append(typeof a.suggestion === 'string' ? `${label}⚠ invalid response (${a.suggestion})` : `${label}${describe(a.suggestion)}`);
  el.appendChild(p);
}
function aiUnavailableMsg() {
  return firebaseConfigured ? null : 'AI disabled: add your Firebase config to .env (see README). Manual grips and STOP still work.';
}
function errText(e: unknown) {
  const m = (e as Error)?.message || String(e);
  return m.length > 220 ? m.slice(0, 220) + '…' : m;
}

// ---------- safety gate for validated suggestions ----------
function clearPending(reason?: string) {
  if (!pending) return;
  pending.el.querySelector('.confirm')?.remove();
  if (reason) pending.el.append(note(reason));
  pending = null;
}

/**
 * Act on a VALIDATED grip. Auto-move only if confidence >= threshold AND no STOP since the request
 * started (epoch). Otherwise ask the user to confirm.
 */
async function actOnSuggestion(el: HTMLElement, grip: Grip, confidence: number, epoch: number, source: 'camera-ai' | 'voice-ai') {
  clearPending();
  if (epoch !== arm.stopEpoch) {
    el.append(note('STOP was pressed while the AI was thinking. Not moving.', 'warn'));
    return;
  }
  if (confidence >= settings.threshold && arm.isConnected()) {
    await arm.sendGrip(grip, source, epoch);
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
  pending = { grip, epoch, el };
  yes.addEventListener('click', async () => {
    const p = pending;
    clearPending();
    if (p) await arm.sendGrip(p.grip, 'confirm', p.epoch); // still refused if STOP happened meanwhile
  });
  no.addEventListener('click', () => clearPending('Cancelled.'));
}

/** Common options for askWithSecondOpinion, wired to STOP + settings + live UI. */
function askOptions<T extends { confidence: number }>(el: HTMLElement, epoch: number, ctl: AbortController, describe: (s: T) => string, logPrefix: string) {
  return {
    threshold: settings.threshold,
    askCloudWhenUnsure: settings.askCloudWhenUnsure,
    signal: ctl.signal,
    stillValid: () => epoch === arm.stopEpoch,
    onAttempt: (a: Attempt<T>) => {
      el.querySelector('.thinking')?.remove();
      addAttempt(el, a, describe);
      const text = typeof a.suggestion === 'string' ? `invalid response (${a.suggestion})` : describe(a.suggestion);
      log(`${logPrefix}${a.secondOpinion ? ' (cloud 2nd opinion)' : ''}: ${text}`, typeof a.suggestion === 'string' ? 'warn' : 'info', a.ai);
      if (epoch === arm.stopEpoch && typeof a.suggestion !== 'string' && !a.secondOpinion
          && a.suggestion.confidence < settings.threshold && settings.askCloudWhenUnsure && a.ai.source === 'on_device'
          && settings.mode !== 'only_on_device' && !("command" in a.suggestion && a.suggestion.command === 'STOP')) {
        el.appendChild(note('On-device model is unsure. Asking the cloud for a second opinion…', 'muted thinking'));
      }
    },
  };
}

// ---------- camera → AI (feature 4) ----------
const video = $<HTMLVideoElement>('video');
let camOn = false;
$('cam-toggle').addEventListener('click', async () => {
  try {
    if (camOn) { stopCamera(video); camOn = false; }
    else { await startCamera(video); camOn = true; }
  } catch (e) {
    log(`Camera error: ${errText(e)}`, 'error');
  }
  $('cam-toggle').textContent = camOn ? 'Stop camera' : 'Start camera';
  ($('grab') as HTMLButtonElement).disabled = !camOn;
});

const describeVision = (s: VisionSuggestion) => `${s.object} → ${GRIP_INFO[s.grip].emoji} ${s.grip} (${s.confidence.toFixed(2)}) · ${s.reason}`;

let grabbing = false;
$('grab').addEventListener('click', async () => {
  const el = $('cam-result');
  const off = aiUnavailableMsg();
  if (off) return setResult(el, [off]);
  if (grabbing) return;
  grabbing = true;
  ($('grab') as HTMLButtonElement).disabled = true;
  const epoch = arm.stopEpoch; // captured BEFORE any AI call
  const ctl = newRequest();
  el.innerHTML = '';
  el.appendChild(note('Thinking…', 'muted thinking'));
  try {
    const frame = captureFrame(video, $<HTMLCanvasElement>('canvas'));
    const r = await askWithSecondOpinion('vision', visionParts(frame), validateVision,
      askOptions(el, epoch, ctl, describeVision, 'Camera'));
    el.querySelector('.thinking')?.remove();
    if (r.cancelled) { el.append(note('STOP pressed: AI request cancelled. Arm NOT moved.', 'warn')); return; }
    if (r.secondOpinionError) el.append(note(`Cloud second opinion failed (${errText(r.secondOpinionError)}). Using the on-device answer.`, 'warn'));
    if (!r.final) { el.append(note('No valid answer. Arm NOT moved.', 'warn')); return; }
    if (r.attempts.length > 1) el.append(note(`Using: ${r.final.grip} (${r.final.confidence.toFixed(2)})`, 'big-ish'));
    await actOnSuggestion(el, r.final.grip, r.final.confidence, epoch, 'camera-ai');
  } catch (e) {
    el.querySelector('.thinking')?.remove();
    el.append(note(`AI error: ${errText(e)}. Arm NOT moved.`, 'warn'));
    log(`Camera AI error: ${errText(e)}`, 'error');
  } finally {
    inflight.delete(ctl);
    grabbing = false;
    ($('grab') as HTMLButtonElement).disabled = !camOn;
  }
});

// ---------- voice / text (feature 5) ----------
const describeVoice = (s: VoiceSuggestion) => `${s.command} (${s.confidence.toFixed(2)}) · ${s.reason}`;

async function handleCommand(text: string, spoken: boolean) {
  const el = $('voice-result');
  text = text.trim();
  if (!text) return;
  const local = matchLocal(text);
  if (local) {
    setResult(el, [`"${text}" → ${local}`, 'Matched locally (no AI).']);
    if (local === 'STOP') emergencyStop('voice-local');
    else await arm.sendGrip(local, 'voice-local');
    return;
  }
  const off = aiUnavailableMsg();
  if (off) return setResult(el, [`"${text}"`, off]);
  const epoch = arm.stopEpoch;
  const ctl = newRequest();
  setResult(el, [`"${text}"`]);
  el.appendChild(note('Thinking…', 'muted thinking'));
  try {
    const r = await askWithSecondOpinion('text', voiceParts(text), validateVoice, {
      ...askOptions(el, epoch, ctl, describeVoice, `${spoken ? 'Voice' : 'Text'} "${text}"`),
      skipSecondOpinion: (s: VoiceSuggestion) => s.command === 'STOP',
    });
    el.querySelector('.thinking')?.remove();
    if (r.cancelled) { el.append(note('STOP pressed: AI request cancelled. Arm NOT moved.', 'warn')); return; }
    if (r.secondOpinionError) el.append(note(`Cloud second opinion failed (${errText(r.secondOpinionError)}). Using the on-device answer.`, 'warn'));
    const s = r.final;
    if (!s) { el.append(note('No valid answer. Arm NOT moved.', 'warn')); return; }
    if (s.command === 'STOP') emergencyStop('voice-ai'); // stopping is always allowed
    else if (s.command === 'NONE') el.append(note('Not a hand command. Nothing sent.'));
    else if (isGrip(s.command)) await actOnSuggestion(el, s.command, s.confidence, epoch, 'voice-ai');
  } catch (e) {
    el.querySelector('.thinking')?.remove();
    el.append(note(`AI error: ${errText(e)}. Arm NOT moved.`, 'warn'));
    log(`Voice AI error: ${errText(e)}`, 'error');
  } finally {
    inflight.delete(ctl);
  }
}

let stopListening: (() => void) | null = null;
$('mic').addEventListener('click', () => {
  if (stopListening) { stopListening(); return; }
  $('mic').textContent = '🔴 Listening… (tap to stop)';
  stopListening = listenOnce(
    (t) => void handleCommand(t, true),
    (err) => {
      stopListening = null;
      $('mic').textContent = '🎤 Speak';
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

// ---------- task assistant (cloud only; user taps each step) ----------
let task: { plan: TaskPlan; next: number; epoch: number } | null = null;

function renderTask() {
  const ol = $<HTMLOListElement>('task-steps');
  ol.innerHTML = '';
  $('task-actions').hidden = !task;
  if (!task) return;
  task.plan.steps.forEach((st, i) => {
    const li = document.createElement('li');
    li.textContent = `${GRIP_INFO[st.grip].emoji} ${st.grip}: ${st.description}`;
    if (i < task!.next) li.className = 'done';
    if (i === task!.next) li.className = 'current';
    ol.appendChild(li);
  });
  const done = task.next >= task.plan.steps.length;
  ($('task-next') as HTMLButtonElement).disabled = done;
  $('task-next').textContent = done ? '✔ Done' : `▶ Step ${task.next + 1}: ${task.plan.steps[task.next].grip}`;
}
function abortTask(reason: string) {
  if (!task) return;
  task = null;
  renderTask();
  $('task-result').append(note(reason, 'warn'));
}

$('task-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const input = $<HTMLInputElement>('task-text');
  const text = input.value.trim();
  const el = $('task-result');
  if (!text) return;
  const off = aiUnavailableMsg();
  if (off) return setResult(el, [off]);
  task = null;
  renderTask();
  const epoch = arm.stopEpoch;
  const ctl = newRequest();
  setResult(el, [`"${text}"`, 'Planning in the cloud…']);
  try {
    const ai = await runHybrid('task', taskParts(text), { cloudOnly: true, signal: ctl.signal });
    if (epoch !== arm.stopEpoch) return setResult(el, ['STOP pressed: plan discarded.'], ai);
    const plan = validateTask(ai.text);
    if (typeof plan === 'string') {
      setResult(el, [`⚠ Invalid plan: ${plan}`, 'Nothing will run.'], ai);
      log(`Task plan invalid: ${plan}`, 'warn', ai);
      return;
    }
    setResult(el, [plan.goal, `${plan.steps.length} steps. Tap "Next" to run each one. STOP aborts.`], ai);
    log(`Task planned: ${plan.goal} (${plan.steps.length} steps)`, 'info', ai);
    task = { plan, next: 0, epoch };
    renderTask();
    input.value = '';
  } catch (err) {
    if (epoch !== arm.stopEpoch) return setResult(el, ['STOP pressed: planning cancelled.']);
    setResult(el, [`Planning failed: ${errText(err)}`, 'The task assistant needs internet (cloud model).']);
    log(`Task planning error: ${errText(err)}`, 'error');
  } finally {
    inflight.delete(ctl);
  }
});

$('task-next').addEventListener('click', async () => {
  if (!task || task.next >= task.plan.steps.length) return;
  const t = task;
  const step = t.plan.steps[t.next];
  // Explicit user tap per step; refused if STOP happened since the plan was made.
  if (await arm.sendGrip(step.grip, 'task', t.epoch)) {
    if (task === t) { t.next++; renderTask(); }
  }
});
$('task-abort').addEventListener('click', () => abortTask('Task aborted.'));

// ---------- settings (feature 7) ----------
const modeSel = $<HTMLSelectElement>('mode');
const mockBox = $<HTMLInputElement>('mock');
const hwSel = $<HTMLSelectElement>('hardware');
const thr = $<HTMLInputElement>('threshold');
const askCloud = $<HTMLInputElement>('ask-cloud');
modeSel.value = settings.mode;
mockBox.checked = settings.mock;
hwSel.value = settings.hardware;
hwSel.disabled = settings.mock;
thr.value = String(settings.threshold);
askCloud.checked = settings.askCloudWhenUnsure;
$('threshold-out').textContent = settings.threshold.toFixed(2);

$('settings-toggle').addEventListener('click', () => {
  const s = $('settings');
  s.hidden = !s.hidden;
  $('settings-toggle').setAttribute('aria-expanded', String(!s.hidden));
  if (!s.hidden) void refreshNano();
});
modeSel.addEventListener('change', () => {
  settings.mode = modeSel.value as Mode;
  setInferenceMode(settings.mode);
  saveSettings(settings);
  log(`Inference mode: ${settings.mode}`);
});
async function applyTransport() {
  hwSel.disabled = settings.mock;
  saveSettings(settings);
  arm.stop('manual');
  await arm.setTransport(settings.mock ? 'mock' : settings.hardware);
  log(`Transport: ${arm.transportName}`);
}
mockBox.addEventListener('change', () => { settings.mock = mockBox.checked; void applyTransport(); });
hwSel.addEventListener('change', () => { settings.hardware = hwSel.value as 'serial' | 'ble'; void applyTransport(); });
thr.addEventListener('input', () => {
  settings.threshold = Math.max(0.6, Number(thr.value));
  $('threshold-out').textContent = settings.threshold.toFixed(2);
  saveSettings(settings);
});
askCloud.addEventListener('change', () => {
  settings.askCloudWhenUnsure = askCloud.checked;
  saveSettings(settings);
  log(`Ask cloud when unsure: ${askCloud.checked ? 'on' : 'off'}`);
});

async function refreshNano() {
  const st = $('nano-status');
  if (!hasPromptApi()) {
    st.textContent = 'not available in this browser (e.g. Android Chrome): cloud will be used.';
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
  };
}

(async () => {
  $('speech-status').textContent = !speechSupported()
    ? 'not supported — use the text box'
    : (await tryEnableLocalSpeech())
      ? 'on-device speech recognition'
      : 'Chrome speech (needs internet; text box works offline)';
})();

if (!firebaseConfigured) log('Firebase not configured: AI features disabled until .env is filled in.', 'warn');
log(`Ready. ${arm.isMock ? 'Mock arm mode.' : 'Real arm mode.'} Press "Connect arm".`);
