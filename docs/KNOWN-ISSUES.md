# Known Issues & Environment Notes: Morrow

| ID | Area | Description | Status / Mitigation |
|---|---|---|---|
| **KI-01** | Local Host Tooling | Android SDK / `adb` / Android emulator is not installed on the current build workstation. | Build & runtime verification uses Jest + React Native Testing Library + TypeScript + ESLint + Metro export, with `eas.json` and `.maestro/` flows prepared for cloud/device Android execution. |
| **KI-02** | Cloud Credentials | Live Supabase URL/Anon Key and Google OAuth Client IDs are external user-supplied credentials. | `.env.example` documents all variables; auth/sync adapters detect unconfigured credentials gracefully and allow full offline/local testing without crashing. |
