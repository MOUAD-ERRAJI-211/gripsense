# GripSense design brief: "a bionic nervous system"

**Idea made visible:** the screen is laid out like the body: *eyes* on the left, the *hand* in the centre, and the *nervous system* on the right. Every AI request travels as a visible pulse: a short, fast amber pulse along the local **reflex** path, and a slower ice-blue pulse along the **brain** path to the cloud. The look is a premium prosthetics-lab instrument: ink, graphite, hairlines, precise mono data, one serif voice for the hero.

## Palette (dark only; contrast checked against `--ink-1` panels)

| Token | Hex | Use | Contrast on #101722 |
|---|---|---|---|
| `--ink-0` | `#070A10` | page background | n/a |
| `--ink-1` | `#101722` | panels | n/a |
| `--ink-2` | `#172031` | raised controls | n/a |
| `--hair` | `#26324A` | hairlines / borders | (decorative) |
| `--text` | `#EAF0F7` | primary text | 15.6:1 |
| `--text-2` | `#9AA8BD` | secondary text | 7.3:1 |
| `--reflex` | `#FFB547` | ⚡ Reflex / local (warm amber) | 10.6:1 |
| `--brain` | `#79D2FF` | ☁️ Brain / cloud (cool ice) | 10.3:1 |
| `--ok` | `#63E6B0` | "connected" dot only | 11.5:1 |
| `--stop` | `#E5162B` | **STOP only** (with white text: 4.9:1) | n/a |

Red is used **nowhere** except STOP (and the STOP state of the hand outline). Amber = local, ice = cloud, everywhere: badges, nodes, pulses, card borders.

## Type
- **Display:** *Instrument Serif* (OFL), for the big grip name under the hand and section numerals. Elegant and humane; it contrasts with the machine.
- **UI:** *Instrument Sans Variable* (OFL), for labels, buttons and body text.
- **Data:** *JetBrains Mono Variable* (OFL), for latencies, timestamps, protocol replies and chips.
- All are self-hosted via `@fontsource` (bundled by Vite; no CDN, no external requests).
- Scale (rem): 0.75 · 0.8125 · 0.9375 · 1.0625 · 1.375 · 2 · 3.5 (hero grip name).

## Layout

Desktop (≥ 1024 px and ≥ 660 px tall): an **app shell that fits the viewport**. Each column scrolls internally, and STOP sits in its **own reserved cell**, so it never covers content.

```
┌──────────────────────────────────────────────────────────────────────────────┐
│ GripSense  ●Connected  ⚡Nano ready  ☁️Brain online  🧠 3 rules   [Connect][⚙] │
├───────────────────────┬──────────────────────────────┬───────────────────────┤
│ 01 EYES               │ 02 HAND                      │ 03 NERVOUS SYSTEM     │
│ ┌───────────────────┐ │  (judge quick-start card)    │  Eyes ─┐              │
│ │ camera feed       │ │                              │        ⚡REFLEX ── Hand│
│ │  ░ scan line ░    │ │        ╭╮╭╮╭╮╭╮              │  Voice ┘   │          │
│ │ [pen · TRIPOD]    │ │        ││││││││   hero       │          ☁️BRAIN ─ Tip │
│ └───────────────────┘ │       ╭┴┴┴┴┴┴┴┴╮  hand       │  ── decision card ──  │
│ [Start] [Grab]        │       ╰────────╯             │  ── task steps ──     │
│ ┌ ⌘ command bar  🎤 ┐ │        Tripod (serif)        │  ── learning/rules ── │
│ └───────────────────┘ │  [✋][✊][🤏][👌][🔑][☝]     │                       │
│ voice result          │   (mini-hand icons)          │ ┌───────────────────┐ │
│ 04 ACTIVITY timeline  │                              │ │   ■ STOP  Esc·Spc │ │
└───────────────────────┴──────────────────────────────┴─┴───────────────────┴─┘
```

Phone (< 1024 px): a single column in this order: status → hand (smaller) → grips → camera → command bar → nervous system → activity. STOP is a **full-width bar fixed to the bottom**, and the page has matching bottom padding.

Settings is a slide-over drawer that stops above the STOP cell, so it never hides STOP.

## Signature elements
- **Hero hand:** an articulated bionic hand drawn in SVG.
  - 4 fingers × 3 phalanges plus a 3-segment thumb. Graphite segments with a light rim, and amber joint rings.
  - Flexion is projected per joint: MCP 85°, PIP 100°, DIP 70° at 100 % flex, using the existing `FLEX` table. A JS tween eases into the target over 480 ms; with reduced motion it jumps.
  - The same geometry renders the **mini-hand grip icons**.
- **Nervous system:** an SVG graph Eyes/Voice → Reflex → Hand, plus Reflex → Brain → Suggestion (dashed back to the hand, meaning "user taps Apply").
  - Pulses travel along the paths. The **real latency** from the SDK result appears on the node, together with where it ran.
- **Eyes:** a camera panel with a corner-bracket viewfinder and a slow scan line (faster while analysing). The detected object and description are drawn on the feed. When the camera is off, an intentional placeholder is shown.
- **Command bar:** palette-style input with a **live waveform** mic. Bars are driven by an `AnalyserNode` and animated with transforms only; if the mic is unavailable, a CSS fallback animation runs.
- **Activity timeline:** a vertical rail with role-coloured dots, mono timestamps and badges.

## Motion
- Transforms/opacity only for pulses, cards and waveform. The hand's geometry is tweened in JS with rAF, on a small SVG.
- `prefers-reduced-motion`: no pulses or scan line, no slide-ins, and the hand jumps to the pose.

## Constraints
- No logos or trademarks in graphics. The favicon is drawn from the hand geometry. No external requests.
- All element IDs used by `src/main.ts` are kept. Safety, AI and protocol logic are unchanged.
