# 04 — Navigation & Interaction Architecture: Morrow

## 1. Expo Router Route Map

```text
app/
├── _layout.tsx                    # Root Providers (Theme, Query, SQLite, Auth, Sync, Toast)
├── index.tsx                      # Entry Gate (auth + onboarding routing)
├── (onboarding)/
│   ├── welcome.tsx                # S01 Welcome
│   ├── preferences.tsx            # S02 Work Preferences
│   └── first-project.tsx          # S04 First Project Setup
├── (auth)/
│   ├── auth.tsx                   # S03 Login / Signup
│   └── forgot-password.tsx        # S03 Password Recovery
├── (tabs)/
│   ├── _layout.tsx                # FloatingDock Shell
│   ├── today.tsx                  # S05 Today Dashboard
│   ├── journal.tsx                # S08 Journal Timeline
│   ├── reports.tsx                # S17 Reports Overview
│   └── projects.tsx               # S14 Project Library
├── timer/
│   └── index.tsx                  # S06 Active Timer Detail
├── reflection/
│   └── [date].tsx                 # S07 Daily Reflection
├── journal/
│   └── calendar.tsx               # S09 Calendar View
├── activity/
│   ├── [id].tsx                   # S10 Activity Detail
│   ├── edit/[id].tsx              # S11 Edit Activity
│   └── manual.tsx                 # S13 Manual Time Entry
├── project/
│   ├── [id].tsx                   # S15 Project Detail
│   └── form.tsx                   # S16 Create / Edit Project
├── reports/
│   ├── daily.tsx                  # S18 Daily Report
│   ├── weekly.tsx                 # S19 Weekly Report
│   └── editor.tsx                 # S20 Report Editor
├── search/
│   └── index.tsx                  # S21 Global Search
└── settings/
    ├── index.tsx                  # S22 Profile & Settings
    ├── appearance.tsx             # S23 Appearance
    └── notifications.tsx          # S24 Notification Preferences
```
*Note: Screen 12 (`CaptureSheet`) is a global bottom-sheet modal mounted at the `(tabs)` / root navigator layer so it overlays smoothly from any tab without losing tab scroll state.*

---

## 2. Floating Bottom Dock Rules

1. **Five Slots, Asymmetric Hierarchy:**
   - Left pair: `Today`, `Journal`
   - Center focal action: Elevated dark charcoal circular **Capture** button (`56dp` visual, `+` icon, opens Screen 12 `CaptureSheet`)
   - Right pair: `Reports`, `Projects`
2. **Visual States:**
   - Active tab: `primaryOlive` icon & `micro` label + subtle pill indicator.
   - Inactive tab: `muted` icon & label.
3. **Retap Behavior:**
   - Tapping the currently active tab scrolls its root list to top (`scrollToOffset(0)` via ref/event) or resets nested tab state to root.
4. **Android Hardware Back Button:**
   - If `CaptureSheet` or `ConfirmDialog` is open, Back closes the sheet/dialog first.
   - On nested screens (`activity/[id]`, `settings/*`, etc.), Back pops the stack normally.
   - On secondary tabs (`Journal`, `Reports`, `Projects`), Back returns to `Today` before exiting the app cleanly.
   - On Edit screens with unsaved changes (`S11`, `S16`, `S20`), `beforeRemove` intercepts Back to confirm discard.

---

## 3. Interaction & Motion Guidelines

- **Button Feedback:** Subtle `scale(0.97)` spring (`damping: 20, stiffness: 300`) + `Haptics.impactAsync(Light)` on Android.
- **Bottom Sheet (`CaptureSheet`):** Smooth vertical spring (`damping: 24, stiffness: 260`) with drag-to-dismiss gesture and keyboard-height translation.
- **Timer State Feedback:** Smooth opacity/color pulse on active status dot (disabled when `reducedMotion` is enabled).
- **Save Success:** Brief haptic `NotificationFeedbackType.Success` + calm Toast (`"Moment remembered"` / `"Report saved"`).
- **Reduced Motion:** When `useReducedMotion()` is true, all animations degrade to instant or `120ms` cross-fades with zero translation/scale bounces.
