# Offline readiness audit — exchange-house scope

Audit date: 2026-12-22
Branch: `dakhlak-conversion`

## Confirmed local foundations
- The app already uses Expo SQLite and keeps exchange rates, rate history, exchange trades, customers, brokers, remittances, payments, expenses, and their ledgers in local tables.
- Exchange trade, payment, expense, broker/customer ledger, and remittance screens generally read and write SQLite directly. This is a useful offline foundation; it is not yet proof that every screen can be entered and used without a server session.
- A local audit log fallback exists when Supabase is unavailable.
- Full local database/photo backup and restore are implemented using device storage and document sharing.
- BalanceScreen has a local center-cash estimate when Supabase is absent, with an explicit warning that server-only opening balances and other devices' activity are omitted.

## Confirmed remote dependencies / offline blockers
- The app imports Supabase client and sync orchestration at the application level. Sync and server-only screens must be optional and must not block local startup.
- User-facing strings and auth flow indicate first sign-in currently requires internet; offline use depends on a previously saved and approved profile/device. A truly server-free first launch therefore still needs a deliberate local-only owner mode and must not impersonate a remotely authenticated employee.
- Center cash online uses `get_center_cash_balance`; broker physical cash uses `get_broker_physical_cash_balances`. The local center figure is explicitly only an estimate, not an authoritative cash count.
- In BalanceScreen, employee personal cash currently reports an error when Supabase is absent instead of deriving a clearly labelled local estimate. Do not substitute broker account receivables for physical cash.
- Daily cash opening/closing history reads and writes remote `daily_cash_openings` / `daily_cash_closings`; there is no verified local equivalent in the current local table inventory. This workflow must be deferred or implemented with a dedicated local cash-count ledger after business semantics are confirmed.
- Pending-balance remittance list is read from a server RPC online; an offline local query exists, but employee filtering is approximate and must be validated before being treated as authoritative.
- Activity history prefers remote `activity_logs`, with a local `audit_logs` fallback. Cloud inbox is strictly a server review feature and should be hidden/disabled in local-only mode.
- Employee role, assigned broker, manager visibility, device approval, and account deactivation are server-governed. A local-only mode must be clearly separated from employee/server roles; it cannot safely emulate server authorization.
- Customer ownership, canonical broker UUIDs, cloud links, and outbox mappings are future sync metadata. Keep them local and non-blocking; do not generate fake UUIDs or treat device-local numeric broker IDs as global IDs.

## Workflows safe to prioritize for local-first completion
1. Currency/rate catalogue and rate history.
2. Buy/sell FX transactions and their two-currency local ledger legs.
3. Broker and customer directories, local statements, and account transfers.
4. Local receipts/payments and local expenses.
5. Remittance create/edit/forward/pay/cancel with atomic SQLite postings and verified status rules.
6. Exchange-only reports, search, and exports from local rows.
7. Local backup/restore and migration preservation.

## Workflows to label unavailable until a local design is implemented
- Server-authoritative physical cash and authoritative multi-device balances.
- Daily opening/closing and counted-cash reconciliation.
- Employee account provisioning, remote device approval/revocation, and centrally enforced employee permissions.
- Cloud inbox, server activity feed, server-side pending-remittance RPC, and cross-device sync.

## Immediate implementation rules
- Local SQLite is the source of truth in this phase; no operation should wait for Supabase or a sync response.
- Do not delete or repurpose existing sync tables/outbox. Keep future sync integration isolated.
- Never show turnover, broker account balance, or an incomplete local sum as physical cash.
- Do not introduce supplier/payable or cash-account semantics without evidence and explicit accounting design.
- Keep every change on `dakhlak-conversion`; no Supabase branch, server migration, deployment, or APK build.

## Validation still required
- Inspect the application root/auth gate and database initialization order to ensure a fresh install can enter local-only mode without network access.
- Add focused local database migration and accounting tests for every exchange workflow before changing financial behavior.
- Run typecheck and accounting tests in CI; device airplane-mode validation remains outstanding until performed on a device.

## Application root / first-launch authentication inspection

- `AuthGate` restores a cached Supabase session and cached server profile. If neither exists, the app renders the email/password sign-in screen; sign-in calls `supabase.auth.signInWithPassword`. The current flow therefore cannot launch a brand-new installation as a standalone local owner.
- Even with a cached session, offline entry requires a cached active `user_profiles` record and a cached device approval matching the current device fingerprint. This is appropriate for the existing multi-user server product, but it is not the requested standalone local-first experience.
- The app automatically starts bidirectional sync while a valid profile/session is active, and the CloudSync context exposes manual sync. A local-only mode must disable both the automatic sync effect and the context action; merely setting an `offlineMode` banner is insufficient.
- `app-rn/supabase.ts` currently creates a client by default from built-in public project URL/key unless environment overrides are supplied. For the offline conversion build, add an explicit compile-time local-only switch that prevents client creation, rather than relying on an unset `.env` or on airplane mode. This must be isolated to `dakhlak-conversion` and must not alter production configuration.
- Safe next code change: implement a compile-time `EXPO_PUBLIC_LOCAL_ONLY=true` guard in the Supabase client module, then add a local-owner startup path in `AuthGate` that creates a device-local identity/profile with manager-like local permissions but a distinct `local_only` marker. Every server sync entry point must refuse to run for that marker. No local-only identity may be uploaded or presented as a Supabase-authenticated account.
- Do not implement a local-only manager by simply faking a Supabase session or by bypassing the existing employee device checks. Local-only mode is a distinct single-device profile, and employee roles remain unavailable until the later server phase.
- This design was recorded only; no app source changes or device tests were made in this inspection.
