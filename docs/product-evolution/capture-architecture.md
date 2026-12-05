# Capture Architecture

## 1. Core Privacy & Trust Principle

Morrow supports **manual capture** and **user-authorized automatic capture**.

> **Hard Privacy Boundary:** Morrow must **NEVER** silently monitor unrelated device activity. No background screen reading, no keylogging, no passive microphone recording, no silent clipboard snooping, and no automatic third-party scraping without explicit user authorization and visible scope controls.

---

## 2. Capture Channels

### 2.1 Manual Quick Capture (Upgraded `CaptureSheet`)
Preserve the single persistent `+` action on `FloatingDock` (`src/design-system/components/FloatingDock.tsx`) opening `CaptureSheet` (`src/features/capture/CaptureSheet.tsx`).

- **Current Modes:** `Quick Note`, `Start Timer`, `Manual Log`.
- **Evolved Modes / Capabilities:**
  - **Quick Work Moment / Memory:** Capture either an `Activity` (today's work log) OR a typed **Work Memory** (`Note`, `Decision`, `Blocker`, `Learning`, `Next Step`, `Resource`) in 2 taps using `FilterChip` selectors, with optional `Project` picker.
  - **Inline Link / Resource Paste (User-Initiated):** Optional URL field when `Resource` is selected (or explicit "Paste link" button tapped by user — never auto-reading clipboard on sheet open).
  - **Optional "Organize with AI" button:** Sends entered raw text to Smart Capture (`Workflow A`) only when the user explicitly taps it; default **Save** remains instant, local, and 0ms network.
  - **Attach to Active Timer:** If a timer is currently running, `CaptureSheet` offers a one-tap chip: *"Attach to active timer: `<title>`"* so mid-session decisions, blockers, and learnings link directly to `activeCtx.activity.id` and `activeCtx.session.id` without interrupting the clock!

### 2.2 Timer-Derived Capture
Preserves `timerRepository` and `app/timer/index.tsx` without breaking timestamp accuracy.

- **During Running/Paused Timer (`app/timer/index.tsx`):**
  - Lightweight **"Add memory to session"** row on `ActiveTimerDetailScreen` lets the user log a `blocker`, `decision`, `learning`, or `note` mid-flow linked to `activity_id` and `time_session_id`.
- **At Stop & Save (`timerRepository.stopAndSave`):**
  - Stopping the timer **immediately persists** the completed `TimeSession` and marks the `Activity` completed (never risking lost time if the user dismisses follow-up UI).
  - Immediately presents an optional, non-blocking **"Session Wrap-Up" prompt** (or bottom sheet):
    - *"Any decision, blocker, or next step from this 45m session?"*
    - One-tap quick add for `Next Step` / `Blocker` / `Learning` / `Decision` pre-linked to `activity_id`, `time_session_id`, and `project_id`, plus a `Done` button to dismiss in 1 tap.
  - Provenance recorded in `memory_sources` (`source_type = 'timer'`, `external_id = time_session.id`).

### 2.3 Voice Transcription & Review
**Explicit User Trigger Only:** Recording begins only when the user taps and holds/presses the **Voice Capture** button inside `CaptureSheet` or Project Brain (requires explicit OS microphone permission via `expo-audio` / `expo-av` at the moment of use).

**Lifecycle:**
1. **Record:** User records a short voice memo (capped, e.g., max 3 minutes) to an app-private temporary cache file (`Paths.cache/voice-<uuid>.m4a`).
2. **Transcribe:**
   - Requires network + authenticated account (unless an offline on-device speech recognizer is explicitly added later; if offline, offer *"Save audio note locally to transcribe later"* or cancel cleanly).
   - Audio is sent over HTTPS to a Supabase Edge Function (`transcribe-and-extract`) which runs speech-to-text (+ optional Smart Capture structuring) and **does not store raw audio permanently on the server** unless explicitly opted in.
   - Delete temporary audio file from device cache once transcription succeeds or is cancelled (`File.delete()`).
3. **Mandatory Review Gate:**
   - Raw transcript is stored in `memory_sources` (`source_type = 'voice'`, `raw_text = transcript`, `metadata_json = { durationMs, language }`).
   - Extracted draft items (e.g., `1 Activity + 1 Decision + 1 Next Step`) are presented in a **Voice Review Screen / Sheet** (`review_status = 'draft'`).
   - User can edit text, change `kind`, reassign `project_id`, uncheck false extractions, or discard entirely.
   - Only checked items transition to `review_status = 'approved'` and enter `memory_items` + `sync_outbox`.
   - Unapproved drafts can be resumed later from a **"Pending Review"** queue in the `Memory` tab or discarded cleanly.

### 2.4 Link and Document References
Solo developers and freelancers constantly reference PRs, GitHub issues, Figma files, Google Docs, invoices, and local spec files.

- **Representation:** Stored as `memory_items` with `kind = 'resource'` and `resource_url` + optional `memory_sources` (`source_type = 'link' | 'document'`).
- **Validation & Normalization:**
  - Accepts `https://`, `http://`, or local document URI/filename references (picked explicitly via `expo-document-picker` when user taps "Attach file reference").
  - URL canonicalization strips tracking query params (`utm_*`, `fbclid`) before computing `external_id` for deduplication.
  - Display metadata (domain badge, path summary) is parsed deterministically on-device without silently crawling authenticated/private URLs in the background.
- **Linking:** Can be attached to a `Project`, an `Activity`, or linked via `memory_relations` (`relation_type = 'evidences'`) to a `Decision` or `Blocker`.

### 2.5 User-Authorized GitHub Import (Future Extension — Phase 4/5)
Designed now in `memory_sources` so schema and dedup require zero rework later.

- **Strict Authorization Rules:**
  - User explicitly connects GitHub via OAuth (token stored server-side in encrypted Supabase Edge vault/table, **never** in client `EXPO_PUBLIC_*` or unencrypted SQLite) and explicitly selects **which repositories** to read (read-only `repo` / `read:user` minimal scope).
  - Triggered manually via **"Import from GitHub"** (or user-enabled periodic pull for selected repos only).
- **Mapping:**
  - Merged PRs / significant commits / closed issues map into an **Import Preview List** (`memory_sources` with `source_type = 'github_import'`, `external_id = 'github:<owner>/<repo>#pr-<num>'` or `'github:<owner>/<repo>@<sha>'`).
  - User selects which items to save as `activity` / `memory_item` (`decision`, `note`, `resource` linking PR URL) and maps them to a Morrow `Project`.
  - **No silent auto-pollutes:** Unapproved imports never appear in Context Resume or Work Timeline until approved.

---

## 3. Source Provenance & Deduplication Architecture

Every non-trivial capture channel writes a `memory_sources` record:

| Source Type | `external_id` Format | `content_hash` Input | Deduplication Behavior |
|---|---|---|---|
| `manual` | `null` (or optional client request ID) | Optional | User can intentionally log similar notes; no aggressive suppression. |
| `timer` | `time_sessions.id` | `null` | One timer session wrap-up source per session ID (re-opening wrap-up updates rather than duplicates). |
| `voice` | `voice:<clientRecordingUuid>` | `sha256(normalizedTranscript)` | Prevents double-creation if user taps Save twice or retries a timed-out transcription request. |
| `link` | Normalized canonical URL (`lowercase host + path + essential query`) | `sha256(canonicalUrl)` | Unique partial index `(user_id, source_type, external_id)` warns *"Already saved to `<Project>`"* and lets user view/link existing resource instead of creating duplicates. |
| `document` | `doc:<filename>:<sizeBytes>` or file hash | `sha256(fileBytesOrMeta)` | Detects duplicate file attachment on the same project. |
| `ai_smart_capture` | `smart:<clientDraftUuid>` | `sha256(rawText)` | Idempotent retry on network hiccup; preserves original `raw_text`. |
| `github_import` | `github:<owner>/<repo>#<kind>-<number_or_sha>` | `sha256(payloadCanonical)` | Unique partial index guarantees re-importing the same PR/commit across syncs or devices never creates duplicate memories. |

---

## 4. Capture Deduplication Flow

```text
Incoming Capture (URL / GitHub / Retry)
   │
   ├── Compute canonical external_id & content_hash
   │
   ├── Query SQLite:
   │     SELECT * FROM memory_sources
   │     WHERE user_id = ? AND source_type = ? AND external_id = ? AND deleted_at IS NULL
   │
   ├── Match found?
   │     ├── YES → Surface existing linked memory_item(s) ("Already remembered on <date>")
   │     │         Offer: [Open existing] or [Link to current project/activity]
   │     └── NO  → Insert memory_source + draft/approved memory_item(s) inside atomic transaction
   │               + enqueueOutboxMutation()
```
