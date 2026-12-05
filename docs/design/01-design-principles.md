# 01 — Design Principles: Morrow

## 1. Visual & Editorial Direction

Morrow's visual identity is **Warm Editorial + Premium Minimalism**.

It draws atmospheric inspiration from well-crafted stationery, editorial journals, and focused developer tools (Things 3, Linear, Apple Journal, Craft)—without copying any layout or proprietary visual element.

**Core Emotional Target:**
- Calm at 8:30 AM when opening the day.
- Effortless at 2:15 PM when capturing a moment between tasks.
- Grounded and rewarding at 6:00 PM when reviewing what was actually accomplished.

---

## 2. Five Pillars of Morrow UI

### 1. Warmth Without Clutter
- Warm stone/parchment canvas (`#F5F4EF` light / `#191A17` dark) softens eye strain compared to sterile `#FFFFFF`/`#000000` extremes.
- Sage olive (`#777C63` / `#A7AD8B`) and warm terracotta clay (`#B8795C` / `#D19A7B`) anchor focus without neon urgency.

### 2. Hierarchy Through Typography & Whitespace, Not Boxes
- Do **not** wrap every section in a bordered card.
- Use grouped editorial lists with subtle hairline dividers (`1px` `border`), generous section breathing room, and clear typographic contrast.
- Reserve elevated surfaces (`surface` / `secondarySurface`) for interactive containers: floating dock, bottom sheets, active timer banner, primary summary blocks, and form inputs.

### 3. Restrained Shape Language
- Buttons, badges, and filter chips use full pill radii (`9999`) for approachable, tactile clarity.
- Inputs use comfortable medium rounding (`14px`).
- Bottom sheets use generous top rounding (`28px`).
- Timeline rows sit cleanly on the canvas or grouped list surface without heavy drop shadows.

### 4. Purposeful, Honest Data Presentation
- **Tabular numerals** (`fontVariant: ['tabular-nums']`) on every timer, duration badge, total metric, and chart label so numbers never jitter when ticking or align cleanly in columns.
- Never show decorative placeholder percentages or smooth fake sparklines when data is empty.

### 5. Calm Motion & Tactile Feedback
- Subtle press scale (`0.97`) and restrained light haptic feedback on primary actions (Save, Start/Pause/Stop Timer).
- Respect OS reduced-motion preferences (`AccessibilityInfo.isReduceMotionEnabled` / Reanimated `useReducedMotion`) by degrading springs to immediate/opacity transitions.
