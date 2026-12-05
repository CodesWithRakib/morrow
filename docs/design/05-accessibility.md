# 05 — Accessibility & Responsive Specification: Morrow

## 1. Touch Targets & Layout Ergonomics

- **Minimum Touch Target:** Every interactive control (buttons, icon buttons, filter chips, calendar day cells, project color swatches, password visibility toggles, back buttons) enforces at least `48dp x 48dp` interactive hit area (via component dimensions or `hitSlop`).
- **Thumb-Zone Ergonomics:** Primary creation action (`Capture`) sits bottom-center in the FloatingDock; primary form CTAs sit in sticky/accessible bottom containers.

---

## 2. Typography & Dynamic Font Scaling

- Respect system font scale (`allowFontScaling={true}` default everywhere).
- Containers use `minHeight` rather than fixed `height` so text scaling up to `1.5x–2.0x` wraps cleanly without clipping or overlapping.
- `FloatingDock` labels use `numberOfLines={1}` + `maxFontSizeMultiplier={1.25}` so bottom tab bar never overflows on 360dp screens.

---

## 3. Screen Reader & Semantic Roles

- Every icon-only button defines `accessibilityRole="button"` and descriptive `accessibilityLabel` (e.g., `"Open Capture"`, `"Show password"`, `"Go to previous month"`).
- Toggle controls (`FilterChip`, switches, theme options) expose `accessibilityState={{ selected, checked, disabled }}`.
- Decorative SVG illustrations set `accessible={false}` and `importantForAccessibility="no-hide-descendants"` so TalkBack skips non-informational artwork.
- Live timers avoid spamming screen readers every second (`accessibilityLiveRegion="none"` on ticking text; announce state transitions like `"Timer paused"` / `"Timer resumed"`).
- Charts in Reports provide full `accessibilityLabel` summaries on each bar (`"Monday: 3 hours 15 minutes across 4 activities"`).

---

## 4. Color Contrast & Non-Color Indicators

- All primary body text (`#252720` on `#F5F4EF` / `#FFFFFF`, and `#F1F0E9` on `#191A17` / `#22231F`) exceeds WCAG AA (`> 10:1`).
- Status is **never** communicated by color alone:
  - Timer Running/Paused includes explicit text label + play/pause icon.
  - Sync states include explicit text (`Offline · 3 pending`, `Synced`, `Conflict`) + distinct icons.
  - Validation errors include explicit error message text + alert icon.

---

## 5. Responsive Breakpoints (Android)

Tested and verified across:
1. **360dp width** (Compact Android): Horizontal padding `16dp`–`20dp`, wrapping chip rows, flexible stat grids (`flexWrap` or 2x2 grid).
2. **393dp width** (Standard Pixel): Balanced editorial margins `20dp`.
3. **432dp+ width** (Large Android / Small Tablet): Max readable content container width (`600dp` centered) for editorial forms and reports so line lengths stay legible.
- Edge-to-edge Android handled via `react-native-safe-area-context` (`SafeAreaProvider`, `useSafeAreaInsets()`) and `expo-status-bar`.
