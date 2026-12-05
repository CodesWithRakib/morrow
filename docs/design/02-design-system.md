# 02 — Design System Specification: Morrow

## 1. Semantic Color Tokens

All UI components consume `useTheme().colors` exclusively. Hardcoded hex literals inside components or screens are prohibited.

### Light Theme (`light`)
| Token | Hex | Usage |
|---|---|---|
| `canvas` | `#F5F4EF` | Primary app background |
| `surface` | `#FFFFFF` | Elevated surfaces, inputs, sheets, active cards |
| `secondarySurface` | `#EAE9E1` | Subtle grouped wells, chips, progress tracks, skeletons |
| `foreground` | `#252720` | Primary editorial text, charcoal Capture CTA |
| `primaryOlive` | `#777C63` | Primary brand accent, active tab, primary focus ring |
| `primaryOliveForeground` | `#FFFFFF` | Text/icons on `primaryOlive` |
| `muted` | `#85867D` | Secondary labels, timestamps, placeholders, inactive tabs |
| `clayAccent` | `#B8795C` | Warm terracotta highlights, reflection & illustration warmth |
| `border` | `#E5E3DA` | Hairline separators, subtle input outlines |
| `captureButton` | `#252720` | Dark charcoal central Capture button |
| `captureIcon` | `#F5F4EF` | Icon inside central Capture button |

### Dark Theme (`dark`)
| Token | Hex | Usage |
|---|---|---|
| `canvas` | `#191A17` | Primary app background |
| `surface` | `#22231F` | Elevated surfaces, inputs, sheets, active cards |
| `secondarySurface` | `#2D2F28` | Subtle grouped wells, chips, progress tracks, skeletons |
| `foreground` | `#F1F0E9` | Primary editorial text |
| `primaryOlive` | `#A7AD8B` | Primary brand accent, active tab |
| `primaryOliveForeground` | `#191A17` | Text/icons on `primaryOlive` |
| `muted` | `#A4A49A` | Secondary labels, timestamps, placeholders |
| `clayAccent` | `#D19A7B` | Warm terracotta highlights |
| `border` | `#383A32` | Hairline separators, subtle input outlines |
| `captureButton` | `#2D2F28` | Dark charcoal/stone central Capture button (distinct with subtle border) |
| `captureIcon` | `#F1F0E9` | Icon inside central Capture button |

### Shared Semantic Status Tokens
| Token | Light | Dark | Usage |
|---|---|---|---|
| `success` | `#54745B` | `#6F9477` | Saved confirmations, synced status, target met |
| `warning` | `#A67A3E` | `#C79958` | Overlap warning, abandoned timer alert, offline pending |
| `danger` | `#B65E55` | `#D17A71` | Destructive delete, validation errors, sync error |
| `info` | `#667D83` | `#849EA5` | Informational banners, tips, paused state |

### Curated Project Color Palette (Validated Values)
Projects store a validated enum/hex from Morrow's editorial palette (usable across both themes):
- `olive` (`#777C63`)
- `clay` (`#B8795C`)
- `slate` (`#667D83`)
- `moss` (`#54745B`)
- `ochre` (`#A67A3E`)
- `plum` (`#7E6570`)
- `espresso` (`#6E5B4B`)
- `cobalt` (`#556A82`)

---

## 2. Typography Scale

Primary Typeface: **Geist Sans** (loaded via `@expo-google-fonts/geist` or bundled `.ttf` assets with graceful system sans-serif fallback).
Numeric styling: `tabular-nums` applied via `DurationText`, `TimerDisplay`, and `StatDisplay`.

| Token | Size (sp) | Line Height | Weight | Tracking | Usage |
|---|---|---|---|---|---|
| `display` | 36 | 42 | 500 | -0.7 | Welcome hero, Active Timer large display |
| `h1` | 30 | 36 | 600 | -0.5 | Screen editorial headers (Today, Journal, Reports) |
| `h2` | 23 | 29 | 600 | -0.3 | Section titles, Today summary total, Project header |
| `h3` | 18 | 24 | 600 | -0.2 | Sheet titles, Card/Report headings, Reflection prompts |
| `bodyLarge` | 16 | 24 | 400 | 0 | Primary editorial body copy, activity descriptions |
| `body` | 14 | 20 | 400 | 0 | Row titles, inputs, report paragraphs |
| `label` | 12 | 16 | 500 | 0.2 | Chips, badges, date headers, form labels |
| `micro` | 11 | 14 | 500 | 0.3 | Dock labels, sync badge, metadata captions |

---

## 3. Spacing, Radii & Elevation

### Spacing Scale (4dp Base Grid)
`xs: 4`, `sm: 8`, `md: 12`, `base: 16`, `lg: 20`, `xl: 24`, `2xl: 32`, `3xl: 40`, `4xl: 56`
- Screen horizontal gutter: `20dp` (scales comfortably across 360dp, 393dp, 432dp).
- Minimum interactive touch target: `48dp x 48dp`.

### Radii Tokens
| Token | Value | Applied To |
|---|---|---|
| `pill` | `9999` | Primary/Secondary buttons, Badges, Filter chips, Floating dock outer shell |
| `circle` | `9999` | Circular IconButtons, Central Capture CTA, Project dot indicators |
| `sheet` | `28` | Top-left & top-right corners of BottomSheet |
| `surface` | `18` | Elevated summary panels, Active timer banner, Modal dialogs |
| `input` | `14` | TextField, TextArea, Select triggers |
| `subtle` | `8` | Small inline callouts, calendar selected day highlight |

### Elevation & Borders
- Default lists & timelines: **no shadow, no outer border**; separated by `1px` `colors.border` hairline inside grouped sections.
- Floating bottom dock: subtle ambient shadow (`elevation: 6` Android, `shadowOpacity: 0.08` iOS) + `1px` `colors.border`.
- Bottom sheets & dialogs: backdrop scrim (`rgba(25, 26, 23, 0.45)`) + `surface` fill.

---

## 4. Reusable Component Library Contract

All core components live under `src/design-system/components/`:
- `BrandMark` — Morrow geometric emblem (sunrise/ledger mark in olive/charcoal/clay).
- `BrandIllustration` — Typed wrapper rendering original SVG illustrations (`welcome`, `capture`, `projects`, `empty-journal`, `empty-search`, `empty-reports`, `saved`, `onboarding`, `botanical-bg`).
- `ScreenHeader` — Safe-area-aware header with optional back button, right action slots, and sync pill.
- `EditorialTitle` — `h1`/`display` heading with optional subtitle.
- `SectionHeading` — Uppercase/editorial section divider with optional trailing action link.
- `FloatingDock` — Bottom navigation dock with Today, Journal, central charcoal Capture CTA, Reports, Projects.
- `CaptureSheet` — Modal/sheet orchestrating Quick Note, Start Timer, and Manual Log launcher.
- `ActivityRow` — Editorial list item showing title, optional project dot/pill, time recorded, and tabular duration.
- `ProjectRow` — Editorial project row with color dot, name, last activity, activity count, and tracked total.
- `DurationText` — Formats seconds cleanly (`1h 25m`, `42m`, `< 1m`) with `tabular-nums`.
- `TimerDisplay` — Live `HH:MM:SS` tabular clock with state badge (`Running`, `Paused`).
- `DateHeader` — Sticky/grouped timeline date label (`Today · Sat, Dec 5` + daily subtotal).
- `FilterChip` — Accessible pill chip (`minHeight: 40`, touch target padded to `48dp`) with active olive state.
- `PrimaryButton` / `SecondaryButton` / `IconButton` — Pill/circle buttons with loading spinner, haptics, and `minHeight: 48`.
- `TextField` / `TextArea` — Labeled inputs with validation error slot, character/helper text, and focus ring.
- `BottomSheet` — Animated Reanimated + Gesture Handler sheet with keyboard avoidance and backdrop dismiss.
- `EmptyState` / `ErrorState` / `LoadingSkeleton` — Unified calm feedback states with illustration & retry CTA.
- `SyncIndicator` — Compact pill (`Synced`, `Syncing...`, `Offline · N pending`, `Conflict`).
- `ReportSection` / `StatDisplay` — Report blocks and KPI displays using tabular numerals.
- `ConfirmDialog` — Accessible modal confirmation for destructive/discard actions.
- `Toast` — Non-blocking feedback banner with optional Undo action.
