# GripSense: demo video script (target 2:50, hard limit 3:00)

**Theme:** *"The reflexes run locally; the brain lives in the cloud and teaches the reflexes."*

**Before recording**
- Arm calibrated (`CALIBRATED = true`), powered, and the HC-05 paired with **both** the laptop and the Android phone. The HC-05 accepts **one connection at a time**: disconnect the laptop before connecting the phone.
- Laptop Chrome with Gemini Nano ready (⚙️ Settings: `text: available`). Android Chrome open on `https://<project-id>.web.app`.
- On the table: a **pen**, a **full water bottle**, a **glass**.
- **Prepare the learning scene:** in ⚙️ Settings, *Clear usage log*, and delete any rules. Then, off camera, do this **3 times**: Grab the pen → if the reflex picks PINCH, tap **Tripod** manually within 30 s (each one is logged as a *correction*). Check that the reflex really picks something other than TRIPOD for your pen; if it already picks TRIPOD, use another object/grip pair.
- Settings: reflex mode `PREFER_ON_DEVICE`, Mock arm **off**. Screen recording on both devices + a second camera on the arm.
- **Official rule: the video must show the project running on its intended platform.** Film the **real app in real Chrome** (laptop + Android phone) **driving the real InMoov arm**, with the arm visible on camera. A Mock-arm take is a backup only for single shots that fail; never make the whole video in Mock mode.
- Use **no Google/Firebase/Gemini/Chrome logos** in titles, thumbnails or overlays. Saying or writing the product names is fine; logos could suggest sponsorship.
- Credit on the closing card: *"Hand: InMoov, open-source design by Gaël Langevin (inmoov.fr)"*.

---

### 0:00–0:15 · Hook
**On screen:** the InMoov hand, then the app.
> "This hand has two kinds of AI. Its reflexes run right here on the device: fast and private. Its brain lives in the cloud: it plans, double-checks, and teaches the reflexes to get better."

### 0:15–0:50 · 1. Reflex acts now, brain refines in parallel
**On screen:** Connect arm → green. Camera → **water bottle** → **Grab**.
- Immediately: `⚡ Reflex (local) · ~xxx ms` *bottle → PINCH or POWER*; the hand moves **right away**. Under it: "Seen: tall plastic bottle, full, ~1 kg".
- A moment later the purple card: `☁️ Brain (cloud) · ~xxx ms` *"Brain: use ✊ POWER: heavy when full, support the base"* with **Apply**. Tap **Apply** and the hand switches. (If the brain agrees instead, the card says *"Brain: POWER is fine. Heavy when full…"* or *"Brain agrees: POWER."*. That's fine too.)
> "The reflex decides in milliseconds, and the image never leaves this laptop. Only a text description goes to the brain, which takes a deeper look while the hand is already moving. The brain can suggest, but it never moves the arm by itself. I tap Apply."

### 0:50–1:20 · 2. Multi-step task
**On screen:** type or say *"pour me a glass of water"*. Voice line: `⚡ Reflex (local)` *Task → asking the brain to plan*. Then the task card: `☁️ Brain (cloud)` with 3–5 steps (POWER: grip the bottle… OPEN: release). Tap **Next** twice; the hand follows each step.
> "The local reflex recognises this is a task, not a single command, and hands it to the brain, together with what the camera just saw. I run each step with a tap. Nothing happens automatically."

### 1:20–1:50 · 3. The cloud teaches the reflexes
**On screen:** ⚙️ Settings → **🧠 Learn from my usage** → `☁️ Brain` → new rule appears: *"Prefer TRIPOD for pens"*; the status reads *"Local AI improved by the cloud: 1 personal rule"*. Close Settings → **Grab the pen** → `⚡ Reflex (local)` now picks **TRIPOD**.
> "Earlier I corrected the hand a few times on pens. The brain read my usage log (text only) and wrote a personal rule. That rule now lives in the local prompt, so the on-device reflex makes the better choice by itself."

### 1:50–2:15 · 4. Wi-Fi off
**On screen:** turn Wi-Fi off (show the OS icon). The header pill changes to *"☁️ Brain offline · reflexes still working"*. Grab the pen → `⚡ Reflex (local)` TRIPOD, hand moves; the brain card says *"Brain offline, reflexes still working."* Type *"make a fist"* → ⚡ POWER.
> "No internet? The reflexes, and the rule they learned, keep working on the device. The brain simply waits until we're back online."
*(If your Chrome can't do on-device images, do this scene with typed/voice commands only, and say so.)*

### 2:15–2:40 · 5. Same app on an Android phone
**On screen:** Wi-Fi back on. Laptop: Disconnect. Phone: same URL → Connect arm → HC-05 → Grab the bottle → `☁️ Reflex (cloud)` + the notice *"On this device the camera image is processed in the cloud"* → the real hand closes → a brain card appears.
> "Same app on an Android phone. There's no on-device model here, so the reflexes run in the cloud, and the app says so clearly. Same arm, same safety rules. It works on any device."

### 2:40–2:55 · STOP + close
**On screen:** start a grip and hit the big red **STOP**: the hand freezes. *(Optional: hit STOP while the brain is planning → "Planning cancelled by STOP.")* Then the README table *"How local and cloud AI complement each other"* → repo URL · Apache-2.0 · Free · *Hand: InMoov by Gaël Langevin (inmoov.fr)*.
> "STOP always works, without AI, and cancels every pending request. Reflexes local, brain in the cloud, built with Firebase AI Logic for #BuildHybridAI."

---
*Cut first if you're over time:* the Apply tap in scene 1, the second Next in scene 2, the typed command in scene 4.
*Not in the video but in the app:* weekly therapist report and hardware troubleshooting (☁️ Brain tools).
