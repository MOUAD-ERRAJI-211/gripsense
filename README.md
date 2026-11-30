# 🦾 GripSense

> **The arm's reflexes run locally for speed and privacy; its brain lives in the cloud to plan, double-check and learn, and it teaches the reflexes to get better every day.**

AI grip control for a 3D-printed prosthetic hand. Built with **Firebase AI Logic** for **#BuildHybridAI 2026**. Free, open source (Apache-2.0).

**Platform: Web (Chrome)**, using the Firebase AI Logic **Web SDK** (`firebase/ai`) with hybrid inference. On-device inference uses **Gemini Nano in desktop Chrome** (Chrome's built-in Prompt API). The same web app also opens in **Chrome on Android**, where web pages have no Gemini Nano, so the reflexes run in the cloud there. GripSense is **not** a native Android or iOS app.

**Live demo:** [gripsense-9b7ad.web.app](https://gripsense-9b7ad.web.app) · **Demo video:** *(YouTube link, added at submission)* · **Try it without hardware:** see [For judges](#for-judges-try-it-without-the-arm).

---

## What it does

Low-cost 3D-printed prosthetic hands offer several grips (fist, pinch, tripod…), but switching between them is slow and often needs the *other* hand. GripSense gives the hand two kinds of AI that work together:

- **⚡ Reflexes (local, Gemini Nano in Chrome):** look at the object and pick a grip *instantly*. Turn "grab the pen" into a grip. Decide whether a phrase is one command or a whole task. The camera image never leaves the device.
- **☁️ Brain (cloud Gemini):** while the hand is already moving, it double-checks the choice from a *text description* ("heavy, use POWER"). It plans multi-step tasks ("pour me a glass of water"), writes a weekly therapist report, and helps troubleshoot the hardware. It also **learns personal rules from your usage and injects them into the reflex prompts**, so the local AI gets better every day.
- **No AI at all** for safety: a huge **STOP** button (and the Esc/Space keys), the single-word commands "stop"/"open", and manual grip buttons.

**Who it helps:** people with upper-limb differences or amputations who use (or build) affordable 3D-printed prosthetic hands, and the makers and therapists who support them.

## How local and cloud AI complement each other

| Job | Local ⚡ Reflex | Cloud ☁️ Brain |
|---|:---:|:---:|
| Recognize the object (image stays on device) | ✅ | |
| Choose the grip instantly / voice → grip | ✅ | |
| Detect "single command vs task" | ✅ | |
| Deeper check in parallel (fragile, heavy, better grip) | | ✅ |
| Multi-step task planning | | ✅ |
| Learn personal rules → improve the local prompts | | ✅ |
| Weekly therapist report, hardware troubleshooting | | ✅ |
| STOP, manual grips | no AI | no AI |

Neither one is a backup for the other. They have different jobs:

1. **Eyes → brain, privacy by design.** The reflex vision model returns `{object, description, grip, confidence, reason}`. **Only the short text description** (e.g. *"tall plastic bottle, half full, ~0.6 kg, not fragile"*) is ever sent to the brain, never the camera image. `runBrain()` only accepts a text prompt, so this holds by construction.
2. **Act now, refine in parallel.** The hand moves on the local grip right away (validated JSON, confidence ≥ threshold, otherwise the user confirms). At the same time, the brain checks the description and grip and returns `{agree, betterGrip, advice}`. If it has something to say, a card appears: *"☁️ Brain: use ✊ POWER: heavy when full, support the base"* with an **Apply** button. **The brain never moves the arm by itself.**
3. **The reflex routes, the brain plans.** The local text model classifies every phrase as `COMMAND`, `TASK` or `NONE`. Commands go straight to the hand. Tasks go to the brain, together with the latest local object description, and come back as validated steps `[{grip, instruction}]`. You tap **Next** for each step; nothing runs automatically.
4. **The cloud teaches local.** Every decision is logged locally (object, local grip, brain suggestion, final choice, manual corrections). **Learn from my usage** (also automatic once a day when online, after ≥5 new entries) sends that *text* log to the brain. It returns up to 10 personal rules such as *"Prefer TRIPOD for pens and pencils"*. The rules are validated, listed in Settings (each can be deleted), and injected into the reflex prompts: *"Local AI improved by the cloud: N personal rules."*
5. **Brain offline? Nothing breaks.** The header shows *"☁️ Brain offline · reflexes still working"*. Camera grips, voice grips and STOP keep working on-device.

Every AI message is labelled with its role, where it ran, and its latency: **⚡ Reflex (local) · 140 ms** or **☁️ Brain (cloud) · 900 ms**.

**Accessibility note:** on devices without Gemini Nano for websites (e.g. **Android Chrome**, weaker laptops), the Firebase AI Logic SDK runs the *reflexes* in the cloud too, labelled **☁️ Reflex (cloud)**, and the camera shows a clear notice that the image is processed in the cloud on that device. Same code, same arm: the app works on any device.

## Screenshots

All taken from real runs of the app (real Firebase AI Logic calls; the arm view is Mock-arm mode).

| | |
|---|---|
| ![Reflex grab and brain check](docs/screenshots/01-reflex-grab-and-brain-check.png) | ![App next to the real InMoov hand](docs/screenshots/02-app-and-real-hand.png) |
| **Eyes → reflex → hand, brain checks in parallel**: "green sponge block → POWER", then the brain: "Limit squeeze force to avoid over-compressing the foam." | **App and the real hand** (hand footage filmed separately, running the same grip commands) |
| ![Brain task plan](docs/screenshots/03-brain-task-plan.png) | ![Learned rule changes the reflex](docs/screenshots/04-learned-rule-changes-reflex.png) |
| **Brain task plan**: "pour me a glass of water" → 5 validated steps, run with Next | **Cloud teaches local**: the learned rule "Prefer PINCH for pens" makes the reflex choose PINCH |

<p align="center"><img src="docs/screenshots/05-phone.png" alt="GripSense on a phone" width="280"></p>

## For judges: try it without the arm

1. Open **https://gripsense-9b7ad.web.app** in **desktop Chrome**. **Mock arm** mode is on by default: an animated on-screen hand plays the arm's role, and the protocol replies (`OK`) are simulated. All AI calls are real Firebase AI Logic calls; only the hardware is simulated.
2. Click **Connect arm** (it connects to the mock instantly). Try the manual grips and the red **STOP** (or the Esc/Space keys).
3. **Camera:** *Start camera* → point at a pen, bottle or key → **Grab**. You'll see a ⚡/☁️ reflex badge, the hand moving, then a ☁️ Brain card.
4. **Text box:** type `make a fist` (reflex command), then `pour me a glass of water` (reflex → brain task plan, then tap **Next**).
5. ⚙️ **Settings:** switch the reflex inference mode (`PREFER_ON_DEVICE` / `ONLY_ON_DEVICE` / `PREFER_IN_CLOUD` / `ONLY_IN_CLOUD`), then tap **Learn from my usage** after a few grabs and manual corrections.

**No arm? No problem.** The official rules say the Sponsor may require physical access to third-party hardware that isn't widely available. GripSense is designed so that this is never needed:
- **Mock arm mode** (default) lets anyone test the full app, including all real Firebase AI Logic calls, without hardware.
- The **firmware** (`firmware/gripsense_arm/gripsense_arm.ino`), **wiring and calibration guide** ([WIRING.md](WIRING.md)) and the **serial protocol** (`G:<GRIP>\n`, `STOP\n`, replies `OK`/`ERR:<msg>`) are all open. Anyone with an InMoov hand, or **any 5-servo hand + Arduino Uno + HC-05**, can reproduce the setup.
- On request I can provide **additional video** of the real arm, e.g. a specific feature or an unedited take.

**To see ⚡ on-device inference**, set up Chrome for Gemini Nano (see [Setup § 5](#5-enable-on-device-gemini-nano-in-chrome-laptop)). Without it, every reflex runs in the cloud and is honestly labelled **☁️ Reflex (cloud)**. Nothing breaks.

## Safety design

- The arm **only** receives commands built by `src/arm/arm.ts` from the fixed grip list in `src/config.ts`. AI text is never forwarded to the arm.
- Every AI response, reflex or brain, is **validated** in `src/ai/validate.ts` (unit-tested: `npm test`). JSON only, grips must come from the list, confidence must be 0–1. A task plan has 1–8 valid steps, and one bad step rejects the whole plan. Personal rules must be one line, name a grip, and not look like instructions.
- Only **reflex** grips can move the arm automatically, and only at confidence ≥ the threshold (default 0.6, can't be set lower). Below that, the user confirms.
- **The brain never moves the arm.** "Apply" cards and task steps each need a tap.
- **STOP** is sent first, synchronously. It then **aborts every pending reflex and brain request** (`AbortSignal`), removes "Apply" buttons, cancels confirmations, aborts a task sequence, and increments a *stop epoch* so any late answer is discarded.
- Firmware: moves **one finger at a time** (only one servo powered, 600 ms each). STOP cancels all pending finger moves immediately and releases the moving finger where it is, and garbage input triggers a STOP.

## Architecture

```mermaid
flowchart LR
  subgraph Browser["Chrome: laptop or Android (same web app)"]
    CAM[Camera frame] --> RV["⚡ Reflex vision<br/>PREFER_ON_DEVICE"]
    MIC[Voice / text] --> LOC{"stop / open / fist?"}
    LOC -- "yes (no AI)" --> ARM
    LOC -- "no" --> RT["⚡ Reflex text<br/>COMMAND / TASK / NONE"]
    RV -->|"validated grip"| GATE{"conf ≥ 0.6?"}
    RT -->|"COMMAND"| GATE
    GATE -->|yes| ARM["arm.ts (only writer to the arm)"]
    GATE -->|no| CONF[User confirms] --> ARM
    RV -->|"TEXT description only"| BC["☁️ Brain check<br/>agree / betterGrip / advice"]
    BC --> CARD["Card + Apply (user tap)"] --> ARM
    RT -->|"TASK"| BT["☁️ Brain plan"] --> STEPS["Steps: user taps Next"] --> ARM
    LOG[("Usage log (localStorage)")] -->|"text"| BL["☁️ Brain learn"] -->|"personal rules"| RULES[("Rules")]
    RULES -->|"injected into prompts"| RV
    RULES --> RT
    STOP[["■ STOP / Esc / Space"]] ==>|"bypasses AI, aborts all requests"| ARM
  end
  ARM -->|"Web Serial over Bluetooth RFCOMM: G:PINCH\n"| HC05[HC-05] --> MCU[Arduino Uno + 5 servos]
```

### Honest notes about on-device support (verified against `firebase@13.4.0`)
- **Images on-device: supported by the SDK.** Its Chrome adapter passes JPEG/PNG `inlineData` to Chrome's Prompt API. Whether *your* Chrome runs image prompts on-device depends on the Chrome version and flags. ⚙️ Settings shows Chrome's own answer (`text: available · image: …`), and the badge always shows where each request really ran.
- **Why two reflex models (vision and text):** the SDK checks on-device availability against the *declared input types*. A single model declaring image input would push even the text reflexes to the cloud on a Chrome without multimodal Nano.
- **`ONLY_ON_DEVICE` without Nano:** the SDK silently uses the cloud when `window.LanguageModel` is missing. GripSense shows an error instead, so the Settings mode demo is truthful.
- **Speech-to-text:** Chrome's Web Speech API normally needs internet. If your Chrome supports on-device speech recognition, GripSense enables it. Offline without it, type in the text box: the reflex still runs on Gemini Nano.
- **Structured output:** reflexes use the Prompt API's `responseConstraint` on-device and `responseSchema` in the cloud. The brain uses `responseSchema`. Everything is validated again in the app.

### Where Firebase AI Logic is imported and called

| What | Where (direct links) |
|---|---|
| `import { getAI, getGenerativeModel, InferenceMode, Schema, … } from 'firebase/ai'` | [`src/firebase.ts#L23-L34`](src/firebase.ts#L23-L34) |
| **App Check first:** `initializeAppCheck(app, { provider: new ReCaptchaEnterpriseProvider(…) })` (dev-only debug token on L76, compiled out of production) | [`src/firebase.ts#L71-L81`](src/firebase.ts#L71-L81) |
| `getAI(app, { backend: new GoogleAIBackend() })`, created *after* App Check | [`src/firebase.ts#L84`](src/firebase.ts#L84) |
| **⚡ Reflex:** `getGenerativeModel(ai, { mode, onDeviceParams, inCloudParams })`, `mode` = `InferenceMode.PREFER_ON_DEVICE` by default | [`src/firebase.ts#L172-L192`](src/firebase.ts#L172-L192) (`buildReflex`) |
| **☁️ Brain:** `getGenerativeModel(ai, { mode: InferenceMode.ONLY_IN_CLOUD, inCloudParams })` | [`src/firebase.ts#L195-L207`](src/firebase.ts#L195-L207) (`buildBrain`) |
| **`model.generateContent(…)` is called here**; the ⚡/☁️ label comes from `result.response.inferenceSource` (set by the SDK, never guessed) | [`src/firebase.ts#L236-L240`](src/firebase.ts#L236-L240) |
| `runReflex()` / `runBrain()` | [`src/firebase.ts#L246`](src/firebase.ts#L246), [`#L256`](src/firebase.ts#L256) |
| Reflex call sites: camera, voice/text | [`src/main.ts#L227`](src/main.ts#L227), [`src/main.ts#L315`](src/main.ts#L315) |
| Brain call sites: check, task, learn, report, help | [`src/main.ts#L263`](src/main.ts#L263), [`#L399`](src/main.ts#L399), [`#L459`](src/main.ts#L459), [`#L494`](src/main.ts#L494), [`#L527`](src/main.ts#L527) |
| Reflex prompts (with personal rules) | [`src/ai/vision.ts#L36`](src/ai/vision.ts#L36), [`src/ai/voice.ts#L24`](src/ai/voice.ts#L24) |
| Brain prompts | [`src/ai/brain.ts`](src/ai/brain.ts) |

Model names are set explicitly in `src/config.ts`: `cloudModel` (reflex cloud path) and `brainModel`.

## Project structure

```
src/config.ts         ← ALL hardware settings: grips, command format, baud rate, BLE UUIDs, model names
src/firebase.ts       ← Firebase app, App Check, ⚡ reflex models + ☁️ brain models
src/arm/              transport.ts, serial.ts (HC-05: laptop + Android), ble.ts (NUS), mock.ts, arm.ts (safety gate)
src/ai/               vision.ts + voice.ts (reflex prompts), brain.ts (brain prompts), validate.ts,
                      memory.ts (usage log + personal rules), rulesText.ts
src/ui/               hand.ts (animated SVG), log.ts (role badges), settings.ts
src/main.ts           UI wiring and orchestration
tests/                node --test unit tests for every AI JSON shape + the usage log
firmware/gripsense_arm/gripsense_arm.ino   Arduino Uno + HC-05 + 5 servos
WIRING.md             wiring table + diagram, power, calibration checklist, HC-05 pairing
```

## Setup

### 1. Prerequisites
- Node.js 20+ and npm, and the Firebase CLI (`npm install -g firebase-tools`)
- **Chrome** (up to date) on a laptop (Windows/macOS/Linux) and/or an **Android phone**

### 2. Install and run (no Firebase needed for mock mode)
```bash
git clone https://github.com/MOUAD-ERRAJI-211/gripsense.git && cd gripsense
npm install
cp .env.example .env      # Windows: copy .env.example .env
npm run dev               # http://localhost:5173
```
Without Firebase config (or without the reCAPTCHA Enterprise key, because **AI only starts after App Check**), the app still runs: Mock arm, manual grips and STOP all work, and the AI panels explain why AI is disabled. Run the unit tests with `npm test` (also part of `npm run build`).

### 3. Create the Firebase project and enable AI Logic
1. In the [Firebase console](https://console.firebase.google.com/), create a project.
2. **Project settings → Your apps → Add app → Web.** Copy the config values into `.env` (`VITE_FIREBASE_*`).
3. **Build → AI Logic → Get started** → choose the **Gemini Developer API** (free tier). Check that the model names in `src/config.ts` (`cloudModel`, `brainModel`) are in the console's model list, and change them if not.

### 4. App Check with reCAPTCHA Enterprise
1. In Google Cloud Console (same project), enable the **reCAPTCHA Enterprise API**, then **Security → reCAPTCHA → Create key**: type *Website*, and add the domains `localhost`, `<project-id>.web.app`, `<project-id>.firebaseapp.com`.
2. Firebase console → **App Check → Apps → your web app → reCAPTCHA Enterprise** → paste the key ID → Save.
3. Put the same key in `.env` as `VITE_RECAPTCHA_ENTERPRISE_SITE_KEY`.
4. **Debug token for local dev:** run `npm run dev` and open DevTools → Console. The SDK prints `App Check debug token: …`. Add it under **App Check → Apps → ⋮ → Manage debug tokens**, and optionally save it as `VITE_APPCHECK_DEBUG_TOKEN`. The debug token is only set when `import.meta.env.DEV` is true, so it never ships in production builds.
5. When requests show as verified in **App Check → APIs → Firebase AI Logic**, click **Enforce**.

### 5. Enable on-device Gemini Nano in Chrome (laptop)
Chrome's requirements: Windows 10/11, macOS 13+, Linux or ChromeOS Plus; ~22 GB free disk space; a GPU with >4 GB VRAM *or* 16 GB RAM and 4+ CPU cores. (Android Chrome has no Gemini Nano for web pages, so the reflexes run in the cloud there.)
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
Vite bakes the `VITE_*` values from your `.env` into the build, so deploy from a machine that has the filled-in `.env`. Live at `https://<project-id>.web.app`. **Use this HTTPS URL on the Android phone**: Web Serial requires a secure context.

## Hardware

Full wiring table, diagram, power notes, calibration checklist and pairing steps: **[WIRING.md](WIRING.md)**.

- **Arduino Uno + HC-05** (Bluetooth Classic SPP, 9600 baud) and **5 servos** (InMoov hand, MG996R-class) on a separate 5–6 V supply
- Grips: `OPEN, POWER, PINCH, TRIPOD, KEY, POINT`. Protocol: `G:<GRIP>\n`, and `STOP\n` stops all finger movement immediately. The arm replies `OK\n` or `ERR:<msg>\n`.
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
- **A finger doesn't move:** test it alone from the Serial Monitor (`F:<finger>:<angle>`, see WIRING.md § 4), and check its signal pin (thumb D3, index D6, middle D9, ring D12, pinky D5).
- **Uno resets when the hand closes:** the servo supply is too weak or the grounds aren't shared (WIRING.md → Power).

## What was built during the submission period

**Existed before the hackathon:** the 3D-printed hand/forearm hardware. It is the **InMoov hand, an open-source design by Gaël Langevin ([inmoov.fr](https://inmoov.fr))**. **I did not design the hand**; I use the InMoov design as published. No software from before the hackathon is used.

**Built during the submission period (Nov 2026):**
- The whole GripSense web app: transport layer (Web Serial for the HC-05 on laptop and Android Chrome, Web Bluetooth NUS, Mock arm), safety gate with stop epoch, animated SVG hand, manual grips, settings.
- **Local ⚡ reflexes + cloud ☁️ brain** with Firebase AI Logic: two `PREFER_ON_DEVICE` reflex models (vision and text) and `ONLY_IN_CLOUD` brain models.
  - Eyes → brain pipeline (only the text description goes to the cloud).
  - Act now, refine in parallel, with brain suggestion cards.
  - Command-vs-task routing, and task planning with tap-per-step.
  - Usage log, and personal rules learned in the cloud and injected into the local prompts.
  - Therapist report, and troubleshooting grounded in WIRING.md.
  - Role/location/latency badges, and brain-offline handling.
- Validation for every AI JSON shape, with unit tests (`npm test`).
- App Check with reCAPTCHA Enterprise (fail-closed), dev-only debug token.
- The serial **command protocol** and the **Arduino firmware** (one-finger-at-a-time motion for power safety, instant STOP, single-finger test command), plus WIRING.md.

## Limitations / next steps
- AI grip choice is a suggestion. The user stays in control (confirm step, Apply cards, tap-per-step tasks, STOP).
- The brain only sees what the reflex describes. A wrong description leads to a wrong second look; the user's corrections feed the learning loop.
- On-device image support depends on the user's Chrome build. The badge always shows what really happened.
- Next: an EMG trigger for "Grab", per-user grip preferences, and a BLE board option.

## Third-party software and credits

| Component | Use | License |
|---|---|---|
| [Firebase JS SDK](https://github.com/firebase/firebase-js-sdk) (`firebase`) | Firebase AI Logic, App Check, App (runtime) | Apache-2.0 |
| [Vite](https://github.com/vitejs/vite) | Dev server + build (dev only) | MIT |
| [TypeScript](https://github.com/microsoft/TypeScript) | Type checking (dev only) | Apache-2.0 |
| Arduino `Servo` and `SoftwareSerial` libraries | Firmware (bundled with the Arduino IDE) | LGPL-2.1 (linked when compiled; not redistributed in this repo) |
| `lightningcss` (via Vite) | CSS minifier at build time only (no code in the app) | MPL-2.0 |
| [InMoov](https://inmoov.fr/) by **Gaël Langevin** | The 3D-printed hand that GripSense controls. **Open-source hardware design by Gaël Langevin, not by me**; no InMoov files are in this repo | InMoov's own terms (CC BY-NC; see inmoov.fr) |

**Apache-2.0 compatibility.** Every runtime package shipped in the web app (checked against `package-lock.json`) is Apache-2.0, MIT, BSD-2/3-Clause, ISC or 0BSD, all compatible with Apache-2.0. MPL-2.0 (`lightningcss`) is a build-time tool only. The Arduino libraries are not redistributed here.

No third-party images, icons, logos or fonts are bundled: icons are Unicode emoji, the hand is an SVG drawn in code, and text uses system fonts. Google, Firebase, Gemini and Chrome are mentioned in text only, to describe the technology used. No logos, and no claim of endorsement or sponsorship. GripSense is free and non-commercial, which matches InMoov's non-commercial terms.

## License
[Apache License 2.0](LICENSE) · Copyright 2026 Mouad Erraji · see also [NOTICE](NOTICE).
The InMoov hand design is not part of this repository and remains under its creator's terms.
