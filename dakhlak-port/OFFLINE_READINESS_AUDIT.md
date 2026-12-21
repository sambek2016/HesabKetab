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