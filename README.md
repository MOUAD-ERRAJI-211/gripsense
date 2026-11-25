# 🦾 GripSense

**Camera and voice grip selection for a 3D-printed prosthetic arm, powered by Firebase AI Logic hybrid inference (Gemini Nano on-device first, cloud Gemini when the device can't, or when the local model is unsure).**

Built for **#BuildHybridAI 2026**. Free, open source (MIT). Runs in **Chrome on a laptop or an Android phone**, both controlling the same arm over Bluetooth.

---

## What it does

Low-cost 3D-printed prosthetic hands usually offer several grips (fist, pinch, tripod…), but switching between them is slow. The usual methods are muscle-signal sequences, app menus, or buttons on the hand that need the *other* hand to press. GripSense makes switching hands-free:

1. **Point the camera** at an object and tap **Grab**. Gemini picks the best grip, e.g. *pen → TRIPOD*, *bottle → POWER*, *key → KEY*.
2. **Or just say it:** "grab the pen", "make a fist", "let go". Single words like "stop" and "open" are matched locally without AI, so they are instant.
3. The grip goes to the arm over **Bluetooth** (HC-05, via Chrome's Web Serial API) as one line, e.g. `G:TRIPOD`.
4. **Task assistant (cloud):** "pour me a glass of water" → a short list of grip steps. You tap **Next** for each step; nothing runs automatically.
5. A **huge STOP button** (plus the Esc/Space keys) is always on screen. STOP never goes through AI.

**Who it helps:** people with upper-limb differences or amputations who use (or build) affordable 3D-printed prosthetic hands, and the makers and clinics that support them.

## Why hybrid inference

A prosthetic hand is used everywhere: in the kitchen, on the bus, with or without Wi-Fi, on a good laptop or a cheap phone. No single place to run the AI is right for all of that, so GripSense routes each task to where it works best:

| Task | Runs where | Why |
|---|---|---|
| STOP, "open", manual grips | **No AI** | Safety and instant response. Never waits for a model. |
| Voice → grip, simple object → grip | **On-device first** (⚡ Gemini Nano) | Fast, private (camera images of your home stay on the device), works offline |
| Local model unsure (confidence below threshold) | **Cloud** (☁️ second opinion) | A bigger model double-checks hard or unusual objects |
| Device can't run Gemini Nano (e.g. Android Chrome, weaker laptops) or the model is still downloading | **Cloud** | Accessibility: it works for everyone, not just people with high-end hardware |
| Multi-step task planning ("pour me a glass of water") | **Cloud only** | Planning needs a larger model; each step still needs the user's tap |

**Same code, same arm, different hardware:** on a capable laptop with Gemini Nano, camera and voice requests run on-device and the badge shows **⚡ On-device**. Open the same URL on an Android phone, where Chrome has no Gemini Nano, and the identical requests fall back to the cloud, showing **☁️ Cloud**. Both control the real arm. Every AI answer shows its badge and latency, so you can see the routing happen.

### How the cloud "second opinion" works (`src/ai/escalate.ts`)
1. The request goes to the hybrid model (`InferenceMode.PREFER_ON_DEVICE`).
2. If the answer came from **on-device** and is **invalid or below the confidence threshold**, and *Ask cloud when unsure* is on (the default), the **same request** (same image or phrase) is sent to an `ONLY_IN_CLOUD` model.
3. Both answers are logged with their ⚡/☁️ badges and latencies. The more confident **valid** answer is used.
4. That answer still goes through the safety gate: below the threshold → the user must confirm. If the cloud fails (e.g. offline), the on-device answer is used, with a confirmation.
5. **STOP aborts the in-flight cloud request** (`AbortSignal`) and invalidates any answer that arrives afterwards.

## Safety design

- The arm **only** receives commands built by `src/arm/arm.ts` from the fixed grip list in `src/config.ts`. AI text is never forwarded to the arm.
- Every AI response is **validated** (`src/ai/validate.ts`): it must be JSON, the grip must be in the list, and the confidence must be a number from 0 to 1. Task plans have 1–8 steps, each a valid grip; one bad step rejects the whole plan. Anything invalid → the arm does not move.
- Confidence **below the threshold** (default 0.6, and it can never be set lower) → the user must confirm, even after the cloud second opinion.
- **STOP** is sent first, synchronously. It then aborts all in-flight cloud requests, cancels pending confirmations, aborts a running task sequence, and increments a "stop epoch" so any late AI answer is discarded.
- Task steps never run automatically. Each one needs a tap on **Next**.
- The firmware fails safe: STOP freezes all fingers in place, garbage input triggers a STOP, and the servos stay unpowered until you mark the arm as calibrated.
- **Mock arm mode** is the default on first run.

## Architecture

```mermaid
flowchart LR
  subgraph Browser["Chrome: laptop or Android (same web app)"]
    CAM[Camera frame] --> VIS[vision.ts]
    MIC[Web Speech / text box] --> LOC{Local keyword?}
    LOC -- "stop / open / fist…" --> ARM
    LOC -- "natural phrase" --> VOI[voice.ts]
    VIS --> ESC["escalate.ts"]
    VOI --> ESC
    ESC --> HY["firebase.ts · getGenerativeModel(ai, { mode: PREFER_ON_DEVICE })"]
    HY -->|"Nano available"| NANO["⚡ Gemini Nano (Chrome Prompt API)"]
    HY -->|"no Nano (Android, weak laptop, downloading)"| CLOUD["☁️ Gemini via Firebase AI Logic<br/>protected by App Check"]
    ESC -->|"on-device answer unsure"| CLOUD2["☁️ ONLY_IN_CLOUD second opinion"]
    ESC --> VAL["validate.ts · JSON + grip list + confidence"]
    VAL -->|"conf ≥ threshold"| ARM["arm.ts (only writer to the arm)"]
    VAL -->|"low conf"| CONF[User confirms] --> ARM
    TASK["Task assistant (cloud only)"] --> NEXT[User taps Next] --> ARM
    STOP[["■ STOP / Esc / Space"]] ==>|"bypasses AI, aborts requests"| ARM
  end
  ARM -->|"Web Serial over Bluetooth RFCOMM: G:PINCH\n"| HC05[HC-05] --> MCU[Arduino Uno + 5 servos]
  ARM -.->|"or Web Bluetooth NUS (future ESP32/HM-10)"| BLE[BLE board]
  ARM -.->|"or Mock"| SVG[Animated SVG hand]
```

### Honest notes about on-device support (verified against `firebase@13.4.0`)

- **Images on-device: supported by the SDK.** The SDK's Chrome adapter accepts JPEG/PNG `inlineData` and passes it to Chrome's Prompt API. Whether *your* Chrome runs image prompts on-device depends on the Chrome version and flags. The Settings panel shows Chrome's own answer (`text: available · image: …`). If image input isn't available, camera requests go to the cloud and **the badge says ☁️ Cloud**.
- **Why two models (vision and text):** the SDK checks on-device availability against the *declared input types*. A single model declaring image input would send even text prompts to the cloud on a Chrome without multimodal Nano.
- **`ONLY_ON_DEVICE` without Nano:** the SDK silently uses the cloud if `window.LanguageModel` doesn't exist. GripSense adds its own check and shows an error instead, so the mode demo is truthful.
- **Speech-to-text:** Chrome's Web Speech API normally uses a Google server, so it needs internet. If your Chrome supports on-device speech recognition, GripSense turns it on. Offline without it, use the **text box**: the typed command still runs on Gemini Nano.
- **Structured output:** on-device uses the Prompt API's `responseConstraint` (JSON Schema), and the cloud uses `responseSchema`. Both are validated again in the app.

### Where Firebase AI Logic is imported and called

| What | File |
|---|---|
| `import { getAI, getGenerativeModel, InferenceMode, … } from 'firebase/ai'` | [`src/firebase.ts`](src/firebase.ts) (top of file) |
| App Check: `initializeAppCheck(app, { provider: new ReCaptchaEnterpriseProvider(…) })` + dev-only debug token | [`src/firebase.ts`](src/firebase.ts) |
| `getAI(app, { backend: new GoogleAIBackend() })` | [`src/firebase.ts`](src/firebase.ts) |
| **`getGenerativeModel(ai, { mode, onDeviceParams, inCloudParams: { model: AI.cloudModel } })`** | [`src/firebase.ts`](src/firebase.ts) → `buildModel()` |
| `model.generateContent(…)`, `response.inferenceSource`, latency, `AbortSignal` | [`src/firebase.ts`](src/firebase.ts) → `runHybrid()` |
| Confidence escalation to `ONLY_IN_CLOUD` | [`src/ai/escalate.ts`](src/ai/escalate.ts) |
| Prompts: camera (image), voice (text), task plan (text) | [`src/ai/vision.ts`](src/ai/vision.ts), [`src/ai/voice.ts`](src/ai/voice.ts), [`src/ai/task.ts`](src/ai/task.ts) |
| Nano download button (`initializeDeviceModel`) | [`src/firebase.ts`](src/firebase.ts) → `downloadOnDeviceModel()` |

## Project structure

```
src/config.ts         ← ALL hardware settings: grips, command format, baud rate, BLE UUIDs, cloud model
src/firebase.ts       ← Firebase app, App Check, firebase/ai hybrid + cloud-only models
src/arm/              transport.ts, serial.ts (HC-05: laptop + Android), ble.ts (NUS), mock.ts, arm.ts (safety gate)
src/ai/               vision.ts, voice.ts, task.ts, escalate.ts, validate.ts
src/ui/               hand.ts (animated SVG), log.ts, settings.ts
src/main.ts           UI wiring
firmware/gripsense_arm/gripsense_arm.ino   Arduino Uno + HC-05 + 5 servos
WIRING.md             wiring table + diagram, power, calibration checklist, HC-05 pairing
```

## Setup

### 1. Prerequisites
- Node.js 20+ and npm, and the Firebase CLI (`npm install -g firebase-tools`)
- **Chrome** (up to date) on a laptop (Windows/macOS/Linux) and/or an **Android phone**

### 2. Install and run (no Firebase needed for mock mode)
```bash
git clone <your-repo-url> gripsense && cd gripsense
npm install
cp .env.example .env      # Windows: copy .env.example .env
npm run dev               # http://localhost:5173
```
Without Firebase config the app still runs: Mock arm, manual grips and STOP all work, and the AI panels say AI is disabled.

### 3. Create the Firebase project and enable AI Logic
1. In the [Firebase console](https://console.firebase.google.com/), create a project.
2. **Project settings → Your apps → Add app → Web.** Copy the config values into `.env` (`VITE_FIREBASE_*`).
3. **Build → AI Logic → Get started** → choose the **Gemini Developer API** (free tier).

### 4. App Check with reCAPTCHA Enterprise
1. In Google Cloud Console (same project), enable the **reCAPTCHA Enterprise API**, then **Security → reCAPTCHA → Create key**: type *Website*, and add the domains `localhost`, `<project-id>.web.app`, `<project-id>.firebaseapp.com`.
2. Firebase console → **App Check → Apps → your web app → reCAPTCHA Enterprise** → paste the key ID → Save.
3. Put the same key in `.env` as `VITE_RECAPTCHA_ENTERPRISE_SITE_KEY`.
4. **Debug token for local dev:** run `npm run dev` and open DevTools → Console. The SDK prints `App Check debug token: …`. Add it under **App Check → Apps → ⋮ → Manage debug tokens**, and optionally save it as `VITE_APPCHECK_DEBUG_TOKEN`. The debug token is only set when `import.meta.env.DEV` is true, so it never ships in production builds.
5. When requests show as verified in **App Check → APIs → Firebase AI Logic**, click **Enforce**.

### 5. Enable on-device Gemini Nano in Chrome (laptop)
Chrome's requirements: Windows 10/11, macOS 13+, Linux or ChromeOS Plus; ~22 GB free disk space; a GPU with >4 GB VRAM *or* 16 GB RAM and 4+ CPU cores. (Android Chrome has no Gemini Nano for web pages, so it uses the cloud.)
1. `chrome://flags`:
   - `#optimization-guide-on-device-model` → **Enabled BypassPerfRequirement**
   - `#prompt-api-for-gemini-nano` → **Enabled**
   - `#prompt-api-for-gemini-nano-multimodal-input` → **Enabled** (image input)
2. Relaunch, then check `chrome://on-device-internals` → *Model status*.
3. In GripSense, open **⚙️ Settings**. If it says `downloadable`, click **Download model**.
4. Flag names change between Chrome releases. If one is missing, search `chrome://flags` for "Prompt API" and see the [Prompt API docs](https://developer.chrome.com/docs/ai/prompt-api).

### 6. Deploy to Firebase Hosting
```bash
firebase login
firebase use --add        # pick your project
npm run deploy            # = tsc + vite build + firebase deploy --only hosting
```
Live at `https://<project-id>.web.app`. **Use this HTTPS URL on the Android phone**: Web Serial requires a secure context.

## Hardware

Full wiring table, diagram, power notes, calibration checklist and pairing steps: **[WIRING.md](WIRING.md)**.

- **Arduino Uno + HC-05** (Bluetooth Classic SPP, 9600 baud) and **5 servos** (InMoov hand, MG996R-class) on a separate 5–6 V supply
- Grips: `OPEN, POWER, PINCH, TRIPOD, KEY, POINT`. Protocol: `G:<GRIP>\n`, and `STOP\n` freezes all fingers. The arm replies `OK\n` or `ERR:<msg>\n`.
- All settings: `src/config.ts` (app) and the CONFIG block at the top of the `.ino` (firmware).

### Connecting the arm (Web Serial is the default)
The `SerialTransport` calls `navigator.serial.requestPort({ allowedBluetoothServiceClassIds: ['00001101-0000-1000-8000-00805f9b34fb'] })`. That Serial Port Profile UUID lets Chrome list Bluetooth Classic (RFCOMM) devices such as the HC-05.

- **Android phone:** pair the HC-05 in Android Bluetooth settings (PIN `1234` or `0000`) → open the **HTTPS** Firebase Hosting URL in Chrome → ⚙️ untick *Mock arm* → **Connect arm** → choose *HC-05*.
- **Laptop:** pair the HC-05 in the OS → **Connect arm** → pick the HC-05 (Windows: the **Outgoing** COM port, or the HC-05 entry listed directly over Bluetooth).
- **Bench test:** plug the Uno in over USB and pick its COM port.
- **BLE (`src/arm/ble.ts`)** is kept for a future ESP32/HM-10 board. The HC-05 doesn't use it.

### Troubleshooting
- **HC-05 not in the picker:** pair it in the OS first. Make sure nothing else is connected to it (one connection at a time). Update Chrome.
- **"Web Serial needs HTTPS":** on the phone, use `https://<project-id>.web.app`, not a `http://192.168…` dev URL.
- **Last reply `ERR:not calibrated`:** finish the calibration checklist in WIRING.md and set `CALIBRATED = true`.
- **Uno resets when the hand closes:** the servo supply is too weak or the grounds aren't shared (WIRING.md → Power).

## What I built during the hackathon
- The GripSense web app: transport layer (Web Serial for HC-05 on laptop and Android, Web Bluetooth NUS, Mock), safety gate with stop-epoch, animated SVG mock hand, manual grips, camera and voice grip selection, hybrid badge + latency log, settings page.
- Hybrid inference with Firebase AI Logic: two `PREFER_ON_DEVICE` models (vision and text), **confidence escalation** to an `ONLY_IN_CLOUD` second opinion, a cloud-only **task assistant**, structured JSON output for both backends, response validation, honest `ONLY_ON_DEVICE` handling, and STOP aborting in-flight requests.
- App Check with reCAPTCHA Enterprise, plus a dev-only debug token.
- Arduino firmware: line protocol, smooth motion, hard STOP (freeze), a calibration mode with per-finger `F:` commands, and an optional hardware-serial mode.
- *(EDIT: which parts of the 3D-printed InMoov arm you built before vs. during the hackathon.)*

## Limitations / next steps
- AI grip choice is a suggestion. The user stays in control (confirm step, STOP, tap-per-step tasks).
- On-device image support depends on the user's Chrome build. The badge always shows what really happened.
- Next: an EMG trigger for "Grab", per-user grip preferences, and a BLE board option.

## License
[MIT](LICENSE)
