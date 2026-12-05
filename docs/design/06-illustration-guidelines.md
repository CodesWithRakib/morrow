# 06 — Illustration Guidelines: Morrow

## 1. Visual Identity & Palette Discipline

Morrow's original SVG illustrations evoke calm editorial printmaking: organic botanical curves, clean stationery geometry, and warm tonal layering.

**Strict Color Rules:**
- Every SVG illustration reads directly from `useTheme().colors` so it adapts cleanly between Light and Dark themes:
  - Warm Cream / Surface (`colors.surface`, `colors.secondarySurface`)
  - Sage Olive (`colors.primaryOlive`)
  - Charcoal / Ink (`colors.foreground`)
  - Terracotta Clay (`colors.clayAccent`)
  - Hairline Stroke (`colors.border`, `colors.muted`)

---

## 2. Required SVG Component Suite (`src/design-system/illustrations/`)

| Illustration Key | Screen(s) | Concept & Composition |
|---|---|---|
| `BrandMark` | S01, S03, Header | Minimal geometric rising-horizon & ledger page mark in Olive, Clay, and Charcoal. |
| `welcome` | S01 | Editorial open notebook/ledger framed by a rising clay sun arc and olive botanical leaf. |
| `onboarding` | S02 | Soft layered horizon waves with subtle dotted time markers. |
| `projects` | S04 | Overlapping tactile project index tabs/folders with olive & terracotta bookmark ribbons. |
| `capture` | S12 (header accent) | Flowing ink pen nib & quiet spark dot representing a captured work moment. |
| `empty-journal` | S05, S08, S09 | Calm open journal page with a resting pen and gentle botanical sprig. |
| `empty-search` | S21 | Minimal magnifying lens over clean editorial ruling lines. |
| `empty-reports` | S17, S18, S19 | Unfilled architectural bar silhouettes and quiet horizon line. |
| `saved` | S07, S20, Feedback | Subtle stamped seal / olive leaf checkmark inside a warm clay circle. |
| `botanical-bg` | S01, S02, S05 (optional) | Ultra-low-opacity (`0.06`–`0.10`) organic leaf/curve corner accent. |

---

## 3. Technical & Accessibility Constraints

1. **Zero Touch Interception:** Background illustrations must sit inside `<View pointerEvents="none">`.
2. **Readability First:** Background illustrations never overlap text blocks at high opacity (`<= 0.12`).
3. **Screen-Reader Hygiene:** Decorative SVGs hide from TalkBack (`accessibilityElementsHidden`, `importantForAccessibility="no-hide-descendants"`).
4. **Vector Crispness:** Built with `react-native-svg` primitives (`Path`, `Circle`, `Rect`, `Line`, `G`)—zero raster `.png` bloat and crisp at all DPIs.
