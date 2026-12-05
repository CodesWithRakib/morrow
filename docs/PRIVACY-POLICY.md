# Privacy Policy — Morrow

**Effective Date:** December 5, 2026

Morrow ("Your work, remembered.") is built on local-first ownership and strict privacy boundaries.

## 1. Data Stored
- **Account Metadata:** Display name, email address, timezone, work preferences, and theme settings.
- **Work Records:** Projects, work activities, time sessions, daily reflections, saved reports, and reminder preferences.

## 2. How Data Is Stored & Protected
- **On Device:** Stored in local SQLite inside your Android app sandbox; authentication tokens are stored in Android Keystore via `expo-secure-store`.
- **In Cloud (When Configured & Signed In):** Stored in Supabase PostgreSQL protected by strict Row Level Security (`auth.uid() = user_id`), ensuring no other user can read or modify your records.
- **Telemetry:** Error logs scrub emails, authentication tokens, and personal reflection/activity note contents.

## 3. Data Export & Deletion
- You can export a complete JSON copy of your records anytime in **Settings → Export all data (JSON)**.
- You can permanently delete your account and all cloud + local records anytime in **Settings → Delete account**.
