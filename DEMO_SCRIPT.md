# GripSense: demo video (as produced, 1:32)

The final video (`GripSense_demo.mp4`, 1920×1080, 30 fps, ~1:32) was assembled by a build script from:
- the real InMoov hand clips,
- real recordings of the GripSense app in Chrome (DevTools screencast) making **real Firebase AI Logic calls**,
- title cards rendered with the app's own fonts.

There's no voice-over: clean English captions are burned in, and the same captions ship as `GripSense_demo.en.srt` for YouTube. There are no Google/Firebase logos anywhere, and no AI result was edited.

| Time | Scene | What you see | Caption (burned in) |
|---|---|---|---|
| 0:00–0:13 | **1. Hook** | Real hand: counting, then a peace sign. Title over a blurred backdrop. | "GripSense: reflexes on the device, a brain in the cloud" · "A 3D-printed InMoov hand, driven from Chrome by GripSense." |
| 0:13–0:19 | **2. Problem** | Title card | "A hand that can make many grips is only useful if you can switch fast." |
| 0:19–0:39 | **3. Grips** (split 60/40) | App (real Chrome, Mock-arm view) taps PINCH → OPEN → TRIPOD → OPEN → POWER → OPEN. Real hand clips on the right, synced to each click and labelled "same grip commands, filmed separately". | "Every grip is one tap away… G:PINCH" · "Tripod, for pens. Fingers move one at a time…" · "Power: a full fist." · "Open. And a big red STOP is always on screen." |
| 0:39–0:52 | **4. AI Grab** (split) | A frame of the foam block (from `catching.mp4` at 1.4 s, cropped) is fed as the fake camera → **Grab** → real reflex *"green sponge block → POWER (0.90)"* (☁️ Reflex (cloud), 1814 ms) → the hand moves → real brain card *"POWER is fine. Limit squeeze force to avoid over-compressing the foam."* (4156 ms). The real hand catches the block on the right. | "Eyes: the camera frame goes to the reflex model." · "The reflex picks a grip and the hand moves at once." · "In parallel the brain gets only a text description…" + note: "This Chrome had no Gemini Nano, so the reflex honestly shows ☁️ cloud. With Nano it runs on-device ⚡." |
| 0:52–1:25 | **5. Brain** (app full screen) | Type "pour me a glass of water" → reflex says TASK → brain plans 5 steps → **Next** ×2 → **Learn from my usage** → rule *"Prefer PINCH for pens…"* → "hold the pen" → reflex now picks **PINCH**, citing the rule. | "Type a task…" · "The ☁️ brain plans the steps. You tap Next…" · "Before this take, the pen grip was corrected 3 times by hand…" · "The rule is injected into the local reflex prompt…" |
| 1:25–1:32 | **6. Close** | Pitch line, "Built with Firebase AI Logic", repo URL, Apache-2.0, "Hand: InMoov, open-source design by Gaël Langevin (inmoov.fr)" | (same as on screen) |

## Honesty notes
- **Grips and AI scenes:** the app runs in Mock-arm mode, and the hand footage was filmed separately running the same grip commands. Both are labelled on screen.
- **Recording Chrome:** it had no Gemini Nano, so every reflex in the video ran in the cloud and is labelled **☁️ Reflex (cloud)**. On a laptop with Nano, the same code shows **⚡ Reflex (local)**.
- **Takes:** the AI Grab used the 4th real attempt. Earlier attempts: "brush → POWER" (wrong label), a slow 6.4 s response, and one script timeout. The brain scene's learning loop was recorded from real calls. Its three "hold the pen" corrections were real app interactions made just before the take.

## Rebuild
`video/` is git-ignored (large media). The build scripts there (`video/build/*.mjs`) need the dev server running (`npm run dev`), the hand clips in `video/hand/`, and `ffmpeg-static` in `video/tools/`:
```
node video/build/make.mjs hook problem grips ai brain close
node video/build/make.mjs final
```
