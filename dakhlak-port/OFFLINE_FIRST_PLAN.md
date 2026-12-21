# Dakhlak conversion — offline-first phase

## User decision (2026-12-22)
Build the exchange-house conversion as a fully usable local/offline application first. Defer all server/Supabase integration work until the local version is complete and reviewed.

## Boundaries
- Work only on `dakhlak-conversion`; leave `react-native-port`, the default branch, and production unchanged.
- Do not create a Supabase branch, call server RPCs for the offline build, deploy migrations, or change production schema/auth/RLS/data during this phase.
- Do not build an APK until the user explicitly requests it after conversion work and checks are complete.
- Keep all exchange-house records on-device in the existing SQLite database. Do not depend on login, internet, or a remote response for local CRUD, balances, reports, or exports unless a feature is explicitly marked as deferred.
- Do not silently remove existing sync code or change the production app. Isolate offline-first behavior behind the conversion branch and keep future sync integration separable.

## Offline acceptance criteria
1. Cold start and core navigation work with airplane mode enabled.
2. Exchange rates and rate history can be created, edited, listed, and retained locally.
3. Buy/sell exchange trades can be created, searched, edited, and reflected consistently in local currency and broker/customer statements.
4. Broker/customer records and exchange-related receipts/payments/remittances can be created and viewed locally with verified accounting semantics.
5. Local cash balances are shown only when supported by an explicit local cash/opening-balance ledger; turnover or unrelated ledgers must not be presented as physical cash.
6. Reports and exports use local records and clearly indicate their local data scope.
7. Data survives app restart and database upgrades; migrations preserve existing rows.
8. No screen blocks local work waiting for Supabase, auth refresh, RPC, or sync. Any future sync is an optional later layer.
9. Unit/type checks and local database migration tests pass; device/airplane-mode validation is recorded separately.

## Work sequence
1. Audit every exchange-house screen and action for network/auth/RPC dependencies; classify as local-ready, server-blocked, or needs business-rule confirmation.
2. Make local SQLite the source of truth for offline-phase exchange workflows. Add missing local tables only where Dakhlak evidence and accounting semantics justify them.
3. Implement and test local CRUD and accounting invariants before adding any remote sync behavior.
4. Complete local balances, reconciliation, statements, reports, and exports without fabricating cash or supplier/payable accounts.
5. Run static checks and unit tests; record device tests as not done until actually performed.
6. Only after local acceptance, design a separate optional sync phase against the existing HesabKetab backend with explicit approval.

## Deferred until a later approved phase
- Supabase branches, migrations, RPCs, schema/RLS/auth changes, server deployment, cloud sync, multi-device reconciliation, and remote backup.
- APK build and release.
