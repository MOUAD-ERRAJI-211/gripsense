# GripSense: demo video script (target 2:50, hard limit 3:00)

**Before recording**
- Arm calibrated (`CALIBRATED = true`), powered, HC-05 paired with **both** the laptop and the Android phone. The HC-05 accepts **one connection at a time**: disconnect the laptop before connecting the phone.
- Laptop Chrome with Gemini Nano ready (⚙️ Settings shows `text: available`). Android Chrome open on `https://<project-id>.web.app`.
- On the table: a **pen**, a **water bottle**, and one **odd object** the on-device model is likely to be unsure about (e.g. a cable tangle, a crumpled bag, an unusual tool). Test it beforehand: you need one that gives a ⚡ confidence below 0.6.
- A second camera (or phone on a tripod) filming the arm; screen recording on the laptop; a phone screen recording on Android.
- Settings: `PREFER_ON_DEVICE`, *Ask cloud when unsure* **on**, Mock arm **off**.
- Record a backup take in **Mock arm** mode in case the hardware misbehaves.

---

### 0:00–0:20 · The problem
**On screen:** the 3D-printed InMoov hand; someone switching grip by pressing a button with their other hand.
> "3D-printed prosthetic hands can do several grips, but switching is slow and often needs your *other* hand. GripSense lets the hand choose the grip, from a camera or your voice, with Gemini running on your device when it can and in the cloud when it should."

### 0:20–0:40 · Connect + manual grips (laptop)
**On screen:** Connect arm → pick HC-05 → green "Connected". Tap **Power**, then **Open**: the real hand and the on-screen hand move together.
> "It connects over Bluetooth right from Chrome. No app install. Manual grips and STOP never need AI."

### 0:40–1:05 · Camera on the laptop: ⚡ on-device
**On screen:** Start camera → **pen** → Grab: `pen → 👌 TRIPOD 0.9`, badge **⚡ On-device · ~xxx ms**. The hand forms a tripod. Then **bottle** → POWER ⚡.
> "On this laptop, Gemini Nano runs inside Chrome. The image never leaves the device, and it answers in milliseconds."
*(If your Chrome can't do on-device images, the badge will say ☁️. Say so and use voice for the ⚡ shot instead. Don't fake it.)*

### 1:05–1:35 · Unsure → cloud second opinion
**On screen:** point at the **odd object** → Grab. First line: **⚡ On-device** `… → PINCH (0.45)`, then "On-device model is unsure. Asking the cloud for a second opinion…", then **☁️ Cloud** `Second opinion: … → KEY (0.85)`. "Using: KEY". The arm moves. Zoom into the log panel: both entries, both badges, both latencies.
> "When the local model isn't sure, it asks the cloud for a second opinion: same image, a bigger model. The cloud has a real job here, handling the hard cases. If both are unsure, I confirm before anything moves."

### 1:35–1:55 · Voice
**On screen:** 🎤 "grab the pen" → TRIPOD ⚡. Say "fist" → "Matched locally (no AI)".
> "Natural phrases run on-device. Simple words like stop, open or fist skip AI entirely."

### 1:55–2:25 · Same app on Android: ☁️ cloud
**On screen:** split screen. Laptop: Disconnect. Phone: open the same URL → ⚙️ shows "Gemini Nano: not available… cloud will be used" → Connect arm → HC-05 → Grab the **bottle** → **☁️ Cloud** POWER. The real arm closes.
> "Same URL on an Android phone. There's no Gemini Nano here, so the exact same code falls back to the cloud. Same arm, same safety checks. Hybrid means it works for everyone, not just people with high-end laptops."

### 2:25–2:45 · STOP
**On screen (phone or laptop):** start POWER, hit the big red **STOP** mid-motion: the hand freezes and the on-screen outline turns red. Then Grab the odd object again and hit STOP during "Asking the cloud…" → "STOP pressed: AI request cancelled. Arm NOT moved."
> "STOP is always on screen. It bypasses AI and cancels any request still in flight, including the cloud second opinion."

### 2:45–2:55 · Close
**On screen:** "Why hybrid" table from the README → repo URL · MIT · Free.
> "GripSense: on-device first, cloud when it matters. Built with Firebase AI Logic for #BuildHybridAI."

---
*Optional if time allows (cut a scene to fit under 3:00):* Task assistant, "pour me a glass of water" → steps with ☁️ badge → tap **Next** twice → STOP aborts the sequence.
*Wi-Fi-off shot (optional, laptop):* turn Wi-Fi off → type "make a fist" → ⚡ On-device POWER.
