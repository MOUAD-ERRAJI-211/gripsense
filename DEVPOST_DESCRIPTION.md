# GripSense: reflexes on the device, a brain in the cloud

**Tagline:** The arm's reflexes run locally for speed and privacy; its brain lives in the cloud to plan, double-check and learn, and it teaches the reflexes to get better every day.

**Platform:** Web (Chrome), Firebase AI Logic Web SDK with hybrid inference (Gemini Nano in Chrome + cloud Gemini).
**Links:** Live demo https://gripsense-9b7ad.web.app · Repo https://github.com/MOUAD-ERRAJI-211/gripsense · Video https://youtu.be/YOUR_VIDEO_ID *(paste the YouTube link)*
**Judges:** works without hardware. Mock arm mode is on by default (see the README section "For judges").
**License:** Apache-2.0 · © 2026 Mouad Erraji

---

## Inspiration
I use a motorised 3D-printed **InMoov** hand, an open-source design by **Gaël Langevin** ([inmoov.fr](https://inmoov.fr)). I did not design the hand. Like most affordable prosthetic hands, it can make several grips (a fist, a pinch, a tripod for pens), but switching between them is slow and often needs the *other* hand to press a button, which is exactly the hand an amputee may not have. Commercial multi-grip hands solve this with expensive sensors. I wanted the hand to *see* what I'm reaching for and pick the grip itself, with a phone or laptop and free tools.

A camera pointed at someone's kitchen, all day, should not stream to a server. And a hand must react in milliseconds, with or without Wi-Fi. But some things *need* a bigger model: planning a task, spotting that a bottle is heavy, learning my habits. So the design became: **local AI for reflexes, cloud AI for the brain, each with its own job.**

## What it does
- **⚡ Reflexes (on-device, Gemini Nano in Chrome):**
  - Look at the object through the camera and pick a grip *instantly*. The hand moves right away.
  - Map phrases like "grab the pen" or "make a fist" to a grip.
  - Decide whether a phrase is **one command** or a **multi-step task**.
  - The camera image never leaves the device.
- **☁️ Brain (cloud Gemini), text only:**
  - **Double-checks in parallel** while the hand is already moving. It reads only the reflex's short text description ("tall plastic bottle, full, ~1 kg") and may answer *"use POWER: heavy when full, support the base"* with an **Apply** button.
  - **Plans tasks** like "pour me a glass of water" into grip steps. The user taps **Next** for each step.
  - **Learns personal rules** from the local usage log (e.g. *"Prefer TRIPOD for pens"*) and **injects them into the on-device reflex prompts**, so the local AI improves every day: *"Local AI improved by the cloud: N personal rules."*
  - Writes a **weekly therapist report** and gives **hardware troubleshooting** steps based on the project's wiring guide.
- **No AI where safety matters:** a giant **STOP** button (plus the Esc/Space keys), "stop"/"open" matched locally, and manual grip buttons.
- The arm connects over **Bluetooth (HC-05) from Chrome via Web Serial**, on a laptop or an Android phone. No app install.
- Every AI message shows **its role, where it really ran, and its latency**: ⚡ Reflex (local) · ms, or ☁️ Brain (cloud) · ms.

## How I built it
- **Firebase AI Logic Web SDK (`firebase/ai`)** with two roles from the same SDK:
  - **Reflex models:** `getGenerativeModel(ai, { mode: InferenceMode.PREFER_ON_DEVICE, onDeviceParams, inCloudParams })`. There are two instances: vision (text+image) and text-only. Chrome checks on-device availability per declared input type, so text reflexes stay on-device even where Nano can't take images.
  - **Brain models:** `getGenerativeModel(ai, { mode: InferenceMode.ONLY_IN_CLOUD, ... })`. `runBrain()` accepts only a text prompt, so camera images *cannot* reach the cloud brain by construction.
  - **Structured output everywhere:** the Prompt API's `responseConstraint` on-device, `responseSchema` in the cloud.
  - The ⚡/☁️ badge comes from the SDK's real `response.inferenceSource`, never guessed.
- **Firebase App Check** with **reCAPTCHA Enterprise**, initialized *before* the AI service. AI is disabled entirely if App Check can't start (fail closed). The debug token is dev-only and compiled out of production builds (verified in the build output).
- **Safety gate:**
  - Only grips from a fixed list can ever be sent, and the command strings are built in code, never taken from AI text.
  - Every AI answer is JSON-validated (unit-tested), and the arm moves automatically only on a validated *reflex* answer with confidence ≥ 0.6.
  - The brain never moves the arm.
  - STOP aborts every in-flight request (`AbortSignal`) and discards late answers with a "stop epoch".
- **Vite + TypeScript, plain DOM.** Accessible, high-contrast, one-handed UI. Deployed on **Firebase Hosting**.
- **Hardware:** Arduino Uno + HC-05 + 5 MG996R-class servos in an InMoov hand. My firmware uses a simple line protocol (`G:PINCH`, `STOP`). It moves **one finger at a time** (attach → move for 600 ms → detach): with all five servos powered at once the hand misbehaved, so only one servo is ever powered. Opening fingers move first (thumb → pinky), then closing fingers (pinky → thumb). STOP cancels the remaining finger moves instantly.

## Challenges I ran into
- **Making local and cloud *complement* each other** instead of "cloud = fallback". The breakthrough was giving the brain jobs the reflex can't do (parallel second look, planning, learning) and having the brain *teach* the reflex through validated personal rules.
- **Privacy vs. a smart brain:** the brain never sees the image, so the reflex has to write a useful one-line description (size, material, fullness, fragility, weight).
- **Hybrid edge cases in the SDK:**
  - A model that declares image input makes Chrome report "unavailable" for *all* prompts where Nano has no image support. Fixed by splitting the reflexes into vision and text models.
  - In `ONLY_ON_DEVICE` mode the SDK silently uses the cloud when Chrome has no Prompt API. I added an explicit check so the demo is truthful.
- **Safety with asynchronous AI:** an answer can arrive *after* STOP. The stop epoch + `AbortSignal` design guarantees late answers never move the arm.
- **Bluetooth Classic in the browser:** Web Bluetooth can't talk to an HC-05. Web Serial with the Serial Port Profile UUID can, on desktop and Android Chrome.

## Accomplishments that I'm proud of
- A complete product loop: see → act instantly → double-check → plan → learn → act better next time.
- The cloud makes the local model better: personal rules learned in the cloud change the next on-device decision.
- Camera images stay on capable devices, and the app clearly tells users when a device has to process them in the cloud.
- The app works with Wi-Fi off (reflexes keep running) and on devices without Gemini Nano (reflexes fall back to the cloud), with no broken screens.
- A STOP that always works and never depends on AI.

## What I learned
- On-device and cloud models are best treated as **different organs with different jobs**, not as primary and backup.
- Hybrid inference needs **honest UI**: users and judges should always see where a prompt actually ran.
- Validating every model output and building commands in code is what makes it acceptable to let AI touch a physical device.

## What's next
- An **EMG (muscle-signal) trigger** for "Grab", so the camera fires without touching the phone.
- Testing with prosthesis users and an occupational therapist, using the weekly report.
- A BLE board (ESP32) option and per-finger force feedback.
- Sharing anonymised, opt-in grip rules between users of the same hand design.

## Hardware & reproducibility
The arm is third-party hardware that isn't widely available, so GripSense never requires it to be judged:
- **Mock arm mode** (default on the hosted app) lets anyone test every feature, including all real Firebase AI Logic calls, without hardware.
- The **firmware**, **wiring and calibration guide (WIRING.md)** and the **serial protocol** (`G:<GRIP>`, `STOP`, replies `OK`/`ERR:`) are open source. Anyone with an InMoov hand, or **any 5-servo hand + Arduino Uno + HC-05**, can reproduce it.
- I can provide **additional video** of the real arm on request.

## What's in the demo video (1:32)
- **Hook and grips:** the real 3D-printed InMoov hand. In the grips scene, the GripSense app (real Chrome, Mock-arm view) is shown next to hand footage filmed separately, running the same grip commands (`G:PINCH`, `G:TRIPOD`, `G:POWER`, `G:OPEN`). The real hand moves one finger at a time, as the firmware does.
- **AI Grab, real calls:** a frame of the green foam block is fed to Chrome as the camera. The reflex answered *"green sponge block → POWER (0.90)"*, and the brain, from text only, answered *"POWER is fine. Limit squeeze force to avoid over-compressing the foam."* The recording Chrome had no Gemini Nano, so the badge honestly shows *☁️ Reflex (cloud)*; with Nano it runs on-device (⚡). Shown next to the real hand catching the same block.
- **Brain, real calls:** "pour me a glass of water" → a 5-step plan run with Next. Then **Learn from my usage**: after three real pen commands corrected by hand, the brain wrote *"Prefer PINCH for pens"*, and the next "hold the pen" made the reflex choose **PINCH**.
- No result in the video was edited. Captions are burned in, and an English `.srt` is uploaded to YouTube.

## Screenshots
See `docs/screenshots/` in the repo (all from real runs).

## What was built during the submission period
- **Existed before:** the 3D-printed hand/forearm hardware only. It is the **InMoov hand, an open-source design by Gaël Langevin (inmoov.fr)**. I did not design the hand.
- **Built during the hackathon:**
  - The whole web app: UI, Mock arm, Web Serial/BLE transports, safety gate.
  - All Firebase AI Logic integration: reflex and brain models, prompts, validation, personal-rule learning, therapist report, troubleshooting.
  - App Check.
  - The serial command protocol, the Arduino firmware, and the wiring/calibration guide.
  - Tests and documentation.

## Built with
Firebase AI Logic (Web SDK, hybrid inference) · Gemini Nano (Chrome built-in Prompt API) · Gemini (cloud) · Firebase App Check · reCAPTCHA Enterprise · Firebase Hosting · TypeScript · Vite · Web Serial API · Web Bluetooth API · Web Speech API · getUserMedia (camera) · Arduino (C++) · HC-05 Bluetooth · MG996R servos · InMoov 3D-printed hand (design by Gaël Langevin)
