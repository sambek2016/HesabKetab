# Dakhlak to HesabKetab — technical assessment

## Isolation
- Work is isolated on branch `dakhlak-conversion`.
- The existing `react-native-port` branch and the current HesabKetab app are not modified.
- No Supabase schema, auth, Edge Function, or production data was changed.
- No APK has been built.

## Supplied package parts
- `Dakhlak.apk` contains the Flutter asset bundle, Android base package, translations, fonts, images, and application resources.
- `split_config.arm64_v8a.apk` contains ARM64 native libraries, including `libapp.so`, `libflutter.so`, and `libsqlite3mc.so`.
- These are complementary APK splits, not a Flutter source project. The Dart source code is not recoverable as normal editable source from these files.

## Confirmed implementation clues from the ARM64 binary
- Flutter / Dart application.
- Local SQLite storage (Drift and SQLite-related packages are referenced).
- Local-network database server and client discovery features are present.
- Online profile/authentication and cloud database backup features are present.
- The binary contains references to Dakhlak's own web/API service and route names for authentication, backups, profile, accounts, currencies, exchanges, journals, products, invoices, transfers, categories, units, reports, and dashboard analytics.
- The presence of these routes proves the APK includes an API client, but does not prove that the backend is accessible, owned by the user, or can be repointed through a setting.

## HesabKetab integration target (read-only schema review)
The existing Supabase project already has relevant entities:
- `user_profiles` and `user_devices` for roles and device approval.
- `financial_records` for synchronized financial data.
- `broker_accounts`, `broker_account_sources`, and cash opening/closing tables.
- `push_devices` and remittance notification outbox tables.

The new app must use the existing HesabKetab authentication, role rules, broker assignment, and financial-record synchronization model. It must not introduce a second competing identity system or weaken RLS/authorization.

## Recommended implementation approach
1. Keep the existing HesabKetab app and production branch untouched.
2. Rebuild the required user experience as a separate application target, reusing only the relevant visual assets and interaction patterns from Dakhlak.
3. Implement a dedicated data adapter for HesabKetab Supabase. Map only the required accounting concepts; do not directly expose Dakhlak's old API endpoints.
4. Start with login/role resolution, local database, offline outbox/inbox, and safe synchronization.
5. Add selected screens and workflows in small increments, then test manager and broker roles independently.
6. Build a new APK only after the user explicitly requests it.

## Important limitations / next checks
- No editable Flutter project was supplied. Repackaging or patching the compiled APK is not a reliable way to replace its backend or business logic.
- The supplied base APK plus ARM64 split is enough to inspect more of the compiled app, but it does not restore the original source project.
- The full split set may include additional ABI, density, or language splits depending on the original installation.
- Before any production integration, inspect the existing HesabKetab auth/RLS policies and synchronization contract. No server changes have been made during this assessment.
