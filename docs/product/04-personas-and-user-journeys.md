# 04 — Personas & User Journeys: Morrow

## 1. Core Personas

### Persona A — Arif, Senior Backend Developer (29)
- **Context:** Works remotely on a microservices team, attends daily 10:00 AM standups, juggles feature work, PR reviews, and incident debugging.
- **Pain:** At standup he blanks on what he fixed yesterday afternoon; during quarterly reviews he under-reports infrastructure work.
- **Goal:** Start a timer when diving into a bug, drop a 3-second Quick Note after a PR review, and copy a crisp Daily Report before standup.
- **Device:** Pixel / Android mid-to-high-tier (393dp width), often on commute Wi-Fi or cellular drops.

### Persona B — Maya, Independent Product Designer & Freelance Consultant (33)
- **Context:** Retainers with 3 clients simultaneously; works across cafes and co-working spaces.
- **Pain:** Loses 2–4 hours of unlogged advisory/revision work each week and hates bloated enterprise time trackers.
- **Goal:** Group work by client project, log missed meetings manually without creating overlapping chaos, and share Weekly Reports every Friday.
- **Device:** Large Android phone (412–432dp width), prefers Dark theme in the evening.

### Persona C — Tariq, Full-Stack Indie Consultant (26)
- **Context:** Builds client MVPs while maintaining open-source tools; values privacy and local-first speed.
- **Pain:** Cloud-only apps stall on weak connections and lock data behind proprietary formats.
- **Goal:** Instant offline capture, transparent JSON export, and calm evening reflections to wind down the workday.
- **Device:** Compact Android phone (360dp width), strict battery and notification hygiene.

---

## 2. Primary User Journeys

### Journey 1 — First-Time Onboarding to First Captured Moment (< 2 minutes)
1. **Welcome (S01):** User opens Morrow → reads *"Your work, remembered."* → taps **Get Started**.
2. **Work Preferences (S02):** Selects `Developer` + `4h` daily target → taps **Continue** (or **Skip**).
3. **Create Account (S03):** Enters name, email, password, accepts terms → taps **Create account** → authenticated via Supabase Auth & local profile initialized.
4. **First Project (S04):** Creates `"Client Portal"` in Sage Olive (or skips) → lands on **Today (S05)**.
5. **First Capture (S12):** Taps dark charcoal central Capture button → types `"Auth middleware refactor"` → selects `"Client Portal"` → taps **Save** → appears immediately on Today timeline.

### Journey 2 — Deep-Work Timer Across App Closure & Pause/Resume
1. User opens **Capture (S12)** → switches to **Start Timer** → enters `"Investigate webhook timeout"` → taps **Start Timer**.
2. App navigates to **Active Timer Detail (S06)** (or shows live widget on Today).
3. After 25 minutes, user taps **Pause** for lunch; closes the app completely.
4. 45 minutes later, user reopens Morrow → **Today (S05)** still shows `"Investigate webhook timeout"` paused at `00:25:00` (paused time excluded).
5. User taps **Resume**, works 20 more minutes, taps **Stop & Save** → session saves `45:00` (`2700s`), Today total updates immediately, and outbox syncs when online.

### Journey 3 — Offline Capture, Reflection, and Reconnect Sync
1. User is on a flight (Airplane Mode).
2. Captures two Quick Notes via **S12**, logs a 1h15m manual entry via **S13**, and writes evening notes in **Daily Reflection (S07)**.
3. **SyncIndicator** calmly shows `Offline · 4 pending`.
4. Upon landing and reconnecting, background/opportunistic sync worker drains the outbox in dependency order (Projects → Activities → TimeSessions → DailyNotes) using idempotency keys → status transitions to `Synced`.

### Journey 4 — Friday Weekly Report Generation & Sharing
1. User opens **Reports (S17)** tab → taps **Weekly Report (S19)**.
2. Reviews real totals (`28h 40m`, `5 active days`, project breakdown bars, highlights, and reflection summary).
3. Taps **Edit & Share Report** → opens **Report Editor (S20)** with pre-populated deterministic sections.
4. Tweaks summary phrasing while preserving original snapshot → taps **Copy** or **Share** to send to client/manager via email or Slack.
