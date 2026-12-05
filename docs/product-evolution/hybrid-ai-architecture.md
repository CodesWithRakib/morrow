# Hybrid AI Architecture

## 1. Architectural Position

AI in Morrow is an **optional application service**, never the core domain engine and never a mandatory dependency.

- **Core Domain (`src/domain/`):** Deterministic timer math, interval merging, Project Brain assembly, Context Resume, keyword/FTS5 search, and daily/weekly reporting remain 100% functional offline and in `local` workspace mode with zero AI calls.
- **AI Application Service (`src/domain/services/ai/` + `src/infrastructure/ai/`):** Defines provider-agnostic ports (`AiGatewayClient`) that call server-side **Supabase Edge Functions** (`supabase/functions/ai-gateway/`).
- **Zero Client Secrets:** No AI provider API keys (`GEMINI_API_KEY`, `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`) ever exist in `.env` `EXPO_PUBLIC_*` variables or the Expo/React Native app bundle.

---

## 2. Three Supported AI Workflows

### Workflow A: Smart Capture
**Flow:** `User Input (text or approved voice transcript)` → `Optional AI Classification & Extraction` → `Structured Draft Preview` → `User Edit & Explicit Approval` → `Authoritative Save`

1. User enters freeform text (e.g., *"Spent 40m debugging webhook retries on Acme Billing; decided to switch to exponential backoff; still blocked on sandbox API key from client; next: test 429 handling"*) and taps **Structure with AI** (optional; user can always save directly as a normal note/activity).
2. Client sends input + user's active project names/IDs to Edge Function `POST /functions/v1/ai-gateway` (`action: 'smart_capture'`).
3. Server returns a strict JSON schema draft containing:
   - Optional suggested `activity` (`title`, `status`, `project_id` suggestion if high confidence).
   - `0..N` candidate `memory_items` (`kind`, `title`, `body`, `importance`, `resource_url`).
   - `source_quote` span pointing back to the user's `raw_text`.
4. Mobile stores the raw input in `memory_sources` (`source_type = 'ai_smart_capture'`) and renders an **Editable Draft Review Sheet** (`review_status = 'draft'` if persisted before confirmation, or in-memory draft until Save).
5. User toggles checkboxes, edits any title/kind/project, and taps **Approve & Save**. Only approved items become `review_status = 'approved'` in SQLite + `sync_outbox`. Original `memory_sources.raw_text` is never overwritten.

### Workflow B: Ask Morrow
**Flow:** `User Question` → `User-Scoped Local Retrieval` → `Grounded Context Packet` → `AI Answer` → `Verified Source References`

1. User asks a question in Memory/Search or inside a Project Brain (e.g., *"Why did we drop SQLite triggers for sync?"* or *"What is still blocking Acme Billing?"*).
2. **User-Scoped Retrieval (On-Device First):** Client runs deterministic FTS5 / keyword + metadata search (`user_id = currentUser.id`, `deleted_at IS NULL`, `review_status = 'approved'`) across `memory_items`, `activities`, `daily_notes`, and `projects`, selecting the top `K` (e.g., max 20) snippets with their exact `id`, `entity_type`, `title`, `date`, and `excerpt` (bounded to a strict token budget, e.g., `<= 6,000` tokens).
3. If `0` relevant records are retrieved locally, **short-circuit immediately without calling AI**: return *"Not found in your recorded work memory."*
4. Otherwise, Edge Function receives the question + bounded `retrieved_records[]` packet (each tagged with `[ref:<entity_type>:<uuid>]`) and returns:
   - `answer` (concise prose referencing only retrieved facts).
   - `found`: `boolean` (`false` if the retrieved records do not answer the question).
   - `citations`: array of `{ entity_type, entity_id, quote }`.
5. **Client Verification Gate:** Before rendering, the client validates every returned `entity_id` against the exact `retrieved_records` Set sent in the request. Any hallucinated or out-of-scope ID is stripped; if `found === true` and `citations.length === 0` after validation, the UI refuses to show an ungrounded factual claim and displays *"I couldn't verify a source in your records for that answer."*
6. User can optionally save the verified Q&A into `ai_artifacts` (`artifact_type = 'ask_answer'`).

### Workflow C: Project Intelligence
**Flow:** `Project Records` → `Bounded Project Context Packet` → `AI Synthesis` → `Source-Linked ai_artifacts Record`

1. Inside `ProjectDetailScreen`, user taps **Generate AI Brief** (never auto-runs silently on screen open to protect cost, privacy, and battery).
2. Client gathers deterministic project data (`project`, latest `N` completed activities, all active `decisions`, open `blockers`, `learnings`, pending `next_steps`, key `resources`, and `source_snapshot_at = max(updated_at)`).
3. Edge Function generates a structured brief (Executive State, Key Decisions, Active Risks/Blockers, Recommended Focus) strictly citing `[ref:memory_item:<id>]` / `[ref:activity:<id>]`.
4. Result is stored in `ai_artifacts` (`artifact_type = 'project_summary'`, `status = 'saved'`, `citations_json`, `source_snapshot_at`).
5. **Staleness Detection:** Whenever `max(project records updated_at) > artifact.source_snapshot_at`, UI displays *"Outdated — new work logged since this brief was generated"* with an optional **Refresh Brief** button.

---

## 3. Mandatory Safety & Honesty Rules

| Rule | Enforcement Mechanism |
|---|---|
| **Never fabricate work, decisions, dates, or facts** | System prompt forbids extrapolation; temperature `<= 0.2`; strict JSON schema output; client-side citation ID whitelist check. |
| **Never overwrite original user content** | `memory_sources.raw_text` is immutable after capture; AI summaries write only to `ai_artifacts`; Smart Capture writes drafts requiring user approval. |
| **Draft approval required** | `memory_items.review_status` defaults to `'draft'` for AI/voice/imported items; Context Resume & Reports exclude `'draft'` rows. |
| **Mandatory source references** | `citations_json` required on every factual Ask Morrow & Project Intelligence response; every citation links directly to `/activity/[id]` or `/memory/[id]` or `/reflection/[date]`. |
| **Explicit "Not Found" state** | When retrieval returns 0 hits or LLM returns `found: false`, display deterministic *"Not found in your Morrow records"* with suggested keywords. |
| **Zero client-side AI credentials** | All provider calls go through Supabase Edge Function `ai-gateway`, authenticated via Supabase user JWT (`Authorization: Bearer <access_token>`). |
| **Core works without AI** | App remains 100% functional when offline, in `local` mode, when user disables AI in Settings, or when Edge Function is unconfigured/unavailable. |

---

## 4. Provider-Agnostic Interface & Server Architecture

### Mobile Port (`src/domain/services/ai/types.ts`)
```ts
export interface AiGatewayPort {
  smartCapture(input: SmartCaptureRequest, signal?: AbortSignal): Promise<SmartCaptureDraftResult>;
  askMorrow(input: AskMorrowRequest, signal?: AbortSignal): Promise<AskMorrowResult>;
  summarizeProject(input: ProjectSummaryRequest, signal?: AbortSignal): Promise<ProjectSummaryResult>;
}
```

### Edge Function Provider Adapter (`supabase/functions/ai-gateway/providers.ts`)
```ts
export interface AiProviderAdapter {
  readonly providerName: string;
  generateStructuredJson<T>(params: {
    model: string;
    systemPrompt: string;
    userPrompt: string;
    jsonSchema: Record<string, unknown>;
    timeoutMs: number;
    signal?: AbortSignal;
  }): Promise<{ data: T; usage?: { inputTokens: number; outputTokens: number } }>;
}
```
Configured via server-only environment variables (`AI_PROVIDER`, `AI_MODEL`, `AI_PROVIDER_API_KEY`). Swapping Gemini / OpenAI / Anthropic requires zero mobile client changes.

---

## 5. Reliability, Quotas, Timeouts, Retries & Failure States

1. **Authentication & Isolation at Edge:** Edge Function verifies Supabase JWT via `supabase.auth.getUser()`, rejects unauthenticated requests (`401`), and logs usage per `auth.uid()` in a server-side `ai_usage_daily` table (service-role write only, RLS read-own).
2. **Usage Limits:**
   - Per-user daily request cap (e.g., configurable `30` requests/day soft quota in Edge Function) and payload size cap (`<= 24 KB` input text) to prevent abuse and surprise bills.
   - Local-only workspace users (no Supabase JWT) see clear messaging: *"AI features require signing in to a Morrow cloud account and an internet connection."*
3. **Timeouts & Cancellation:**
   - Client passes `AbortController` with hard timeout (`15s` for Smart Capture, `25s` for Ask Morrow / Project Intelligence) and cancels immediately if the user dismisses the sheet or navigates away.
4. **Retries:**
   - Retry at most **once** on transient `502/503/504` with `800ms` backoff; never retry `400`, `401`, `429` (rate limit), or abort errors.
5. **Failure States (Graceful Degradation):**
   - `OFFLINE`: *"You're offline. Save your note manually now — you can organize it anytime."*
   - `RATE_LIMITED`: *"Daily AI limit reached. Manual capture and search remain available."*
   - `TIMEOUT` / `PROVIDER_ERROR`: *"AI assistant timed out. Your text wasn't lost — save directly or retry."*
   - `INVALID_CITATIONS`: Reject unverified output and prompt user to search records directly.

---

## 6. Search Strategy Evaluation: Keyword / FTS5 vs. Embeddings

| Criterion | SQLite FTS5 + Tokenized Keyword (Recommended) | Vector Embeddings + pgvector |
|---|---|---|
| **Offline-First Fit** | 100% offline in `expo-sqlite`; zero network needed | Requires remote embedding API or heavy on-device ML model (~50–150 MB) |
| **User Isolation & Sync** | Lives inside existing `morrow.db` scoped by `user_id`; zero extra sync payload | Requires syncing large float vectors (`1536 * 4 bytes` per item) or cloud-only search |
| **Corpus Scale (Solo Dev)** | Typical solo user has `500–20,000` activities/memories; FTS5 BM25 queries run in `< 5ms` | Over-engineered for `< 20k` personal structured records |
| **Explainability & Grounding** | Exact lexical & prefix matches (`title`, `body`, `tags`, `project`, `kind`) | Opaque similarity scores can surface plausible-sounding false positives |
| **Complexity & Cost** | Zero external cost, zero new dependencies | Extra API cost, background indexing pipeline, stale vector drift |

**Decision:** **Use SQLite FTS5 (`memory_fts` + `activity_fts`) with `LIKE` fallback** and structured filters (`project_id`, `kind`, `status`, `dateRange`) for both Global Search and Ask Morrow retrieval. **Do NOT add embeddings or vector search** in Phase 1–3. Re-evaluate only if real-world user telemetry shows semantic recall failures across large (`> 10,000` items) personal memory corpora.
