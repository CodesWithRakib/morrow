# FTS5 Compatibility Report

**Audit Date:** 2026-12-05  
**Target Dependency:** `expo-sqlite ~58.0.18` (and Jest `node:sqlite` via `DatabaseSync`)

---

## 1. Runtime Verification Matrix

| Runtime | SQLite Version | FTS5 Status | Evidence / Verification Method |
|---|---|---|---|
| **Jest Test Runtime (`node:sqlite`)** | `3.53.4` (Node `v26.8.1`) | **VERIFIED PASS** | Executed live probe via `node -e` using `DatabaseSync(':memory:')` |
| **Expo SQLite — Android** | `3.53.3` (vendored `sqlite3.c`) | **VERIFIED COMPILED IN** *(runtime device test pending Android SDK/EAS)* | Inspected `node_modules/expo-sqlite/android/build.gradle` (`lines 30–32`) & `vendor/sqlite3/sqlite3.h` (`lines 149–150`) |
| **Expo SQLite — iOS** | `3.53.3` (vendored `sqlite3.c`) | **VERIFIED COMPILED IN** *(runtime device test pending iOS build)* | Inspected `node_modules/expo-sqlite/ios/ExpoSQLite.podspec` (`lines 42–44`) & `vendor/sqlite3/sqlite3.h` (`lines 149–150`) |
| **Expo SQLite — Web (`wa-sqlite`)** | WASM (`wa-sqlite.wasm`) | **NOT ENABLED BY DEFAULT** | Inspected `node_modules/expo-sqlite/CHANGELOG.md` (`58.0.12`, `line 46`) and searched `node_modules/expo-sqlite/web/wa-sqlite/` (`0` `fts5`/`FTS5` symbol matches) |

---

## 2. Exact Probe Evidence (`node:sqlite`)

Executed directly against Node `v26.8.1` (`SQLite 3.53.4`):

1. **DDL & Tokenizer:**
   `CREATE VIRTUAL TABLE memory_items_fts USING fts5(item_id UNINDEXED, user_id UNINDEXED, title, body, tags_text, tokenize='unicode61');` → **Succeeded**.
2. **DML & `MATCH` + `bm25()`:**
   - `INSERT`, `UPDATE`, `DELETE` on FTS5 virtual table → **Succeeded**.
   - Prefix query `WHERE items_fts MATCH 'Postgres*' AND user_id = 'u1'` with `bm25(items_fts)` → **Succeeded** (`[{"item_id":"1","user_id":"u1","score":-9.447852760736198e-7}]`).
3. **Sync Triggers (`AFTER INSERT` / `AFTER UPDATE` / `AFTER DELETE`):**
   - Verified `WHEN NEW.deleted_at IS NULL AND NEW.review_status = 'approved'` on `AFTER INSERT`: inserting a `draft` row excluded it from `memory_items_fts`; approving it (`UPDATE ... SET review_status = 'approved'`) inserted it via `AFTER UPDATE`; soft-deleting (`UPDATE ... SET deleted_at = ...`) removed it via `AFTER UPDATE`. → **All 3 trigger states verified passing**.

---

## 3. Native & Web `expo-sqlite` Inspection Evidence

1. **Android (`node_modules/expo-sqlite/android/build.gradle` lines 30–32):**
   ```groovy
   if (findProperty('expo.sqlite.enableFTS') != 'false') {
     buildFlags <<= ' -DSQLITE_ENABLE_FTS4=1 -DSQLITE_ENABLE_FTS3_PARENTHESIS=1 -DSQLITE_ENABLE_FTS5=1'
   }
   ```
   `app.config.ts` does not disable `enableFTS`, so Android EAS/dev-client builds compile vendored SQLite `3.53.3` with FTS5 enabled.
2. **iOS (`node_modules/expo-sqlite/ios/ExpoSQLite.podspec` lines 42–44):**
   ```ruby
   unless podfile_properties['expo.sqlite.enableFTS'] == 'false'
     sqlite_cflags << ' -DSQLITE_ENABLE_FTS4=1 -DSQLITE_ENABLE_FTS3_PARENTHESIS=1 -DSQLITE_ENABLE_FTS5=1'
   end
   ```
   iOS builds likewise compile vendored SQLite `3.53.3` with FTS5 enabled by default.
3. **Web (`node_modules/expo-sqlite/CHANGELOG.md` line 46 & `web/wa-sqlite/`):**
   - Default `wa-sqlite.wasm` in `expo-sqlite` does **not** include FTS5 unless a custom WASM URL is supplied via `configureWeb({ wasmURL })`.
   - Therefore, any migration or repository that unconditionally executes `CREATE VIRTUAL TABLE ... USING fts5` or `MATCH` **would crash on Expo Web**!

---

## 4. Runtime Limitations & Edge Cases

1. **Web Runtime Failure Without Guard:** `expo start --web` uses `wa-sqlite.wasm`, which lacks FTS5 by default.
2. **FTS5 `MATCH` Syntax Exceptions:** Raw user queries containing FTS5 operators or punctuation (`-`, `:`, `"`, `*`, `OR`, `AND`, `NEAR`, `/`, `@`, `#`) throw `fts5: syntax error` if passed unescaped to `MATCH`.
   - **Required Sanitizer:** Tokenize user query on whitespace/punctuation into alphanumeric terms, wrap each token in double quotes with optional prefix wildcard (`"term"*`), and join with space (implicit `AND`). If sanitization yields empty string, bypass FTS5 or return empty/filtered results.
3. **Non-Transactional Virtual Table Note:** Creating `memory_items_fts` safely inside migration v5 must check capability first; if `CREATE VIRTUAL TABLE` throws `no such module: fts5`, migration v5 must record a non-fatal fallback state rather than aborting app startup!

---

## 5. Required Fallback Architecture (Mandatory for Phase 1)

1. **Migration v5 Capability Probe (`supportsFts5`):**
   - Attempt `CREATE VIRTUAL TABLE IF NOT EXISTS memory_items_fts USING fts5(...)` + triggers inside a guarded block (or run a benign `CREATE VIRTUAL TABLE temp._fts5_probe USING fts5(x); DROP TABLE temp._fts5_probe;` check before creating `memory_items_fts` and triggers).
   - If FTS5 is unavailable (e.g., Web `wa-sqlite` or custom Android builds with `enableFTS=false`), skip FTS5 virtual table + trigger creation cleanly and mark migration v5 complete so the app boots with 0 errors.
2. **Query-Time Routing in `memoryRepository.searchMemories`:**
   - Check `hasFts5Table(db)` (cached per connection after first check: `SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'memory_items_fts'`).
   - **Path A (FTS5 available):** Sanitize query → `JOIN memory_items_fts ON memory_items_fts.item_id = m.id WHERE m.user_id = ? AND m.deleted_at IS NULL AND m.review_status = 'approved' AND memory_items_fts MATCH ? ORDER BY bm25(memory_items_fts), m.occurred_at DESC`.
   - **Path B (`LIKE` fallback — always tested in Jest too!):** `WHERE m.user_id = ? AND m.deleted_at IS NULL AND m.review_status = 'approved' AND (LOWER(m.title) LIKE ? OR LOWER(m.body) LIKE ? OR LOWER(m.tags_json) LIKE ?) ORDER BY m.occurred_at DESC`.
3. **Verification Requirement:** `MOR-004` integration tests must test **both** the FTS5 search path AND the `LIKE` fallback path explicitly.
