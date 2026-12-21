# Dakhlak conversion — codebase audit

Branch: `dakhlak-conversion`
Audited against `app-rn/App.tsx`, `app-rn/supabase.ts`, and `app-rn/sync-orchestrator.ts`.

## What is already present in the HesabKetab React Native foundation

The current React Native app is not an empty shell. It already has:
- Supabase Auth, profile lookup through `user_profiles`, role checks for admin/employee, device approval checks through `user_devices`, and cached/offline session handling.
- SQLite initialization and a local financial schema.
- Offline sync inbox/outbox/link tables and bidirectional upload/download orchestration.
- Existing workflows for customers, brokers, remittances, exchange transactions/rates, payments, expenses, balances, reports, backup, activity, employees/devices, reminders and support.

The app's module-key union currently contains:
`parties, customers, exchange, remittances, brokers, payments, expenses, reports, balance, backup, activity, inbox, settings, reportCenter, support, pinSettings, devices, employees, reminders, appearance, about`.

## Local SQLite tables found in the React Native app

`cloud_sync_inbox`, `cloud_sync_state`, `cloud_sync_outbox`, `cloud_sync_links`, `canonical_broker_links`, `broker_directory_cache`, `customers`, `customer_ledger`, `exchange_rates`, `rate_history`, `exchange_transactions`, `products`, `account_transactions`, `transaction_items`, `payments`, `expenses`, `customer_manual_ledger`, `remittances`, `brokers`, `broker_ledger`, `broker_exchange_ledger`, `broker_payment_ledger`, `audit_logs`, `manager_remittance_overrides`, `legacy_import_runs`.

## Dakhlak feature comparison

| Dakhlak feature group | Existing HesabKetab foundation | Audit result / next action |
|---|---|---|
| Authentication and profile | Supabase Auth + `user_profiles` + device approval | Reuse; do not add a second auth service |
| Accounts / account balances | `balance`, customers/brokers ledgers, payments and expenses | Partial semantic match; define account types and opening/closing balance rules before mapping |
| Currencies | `exchange_rates`, `rate_history`, `exchange_transactions` | Existing foundation; compare precision, currency codes and rate conventions |
| Exchanges | `exchange` module + `exchange_transactions` | Existing foundation; audit fields and workflows against Dakhlak |
| Journals | `audit_logs`, customer/broker ledgers and financial records sync | Not equivalent to a full general ledger; needs a separate accounting design if Dakhlak journal means double-entry |
| Products | `products`, `account_transactions`, `transaction_items` | Data foundation exists; no dedicated Products module key found; inspect screens and CRUD coverage |
| Invoices | `account_transactions`, `transaction_items`, `payments` | Possible partial match; invoice lifecycle and numbering need explicit mapping |
| Transfers | Remittances and broker/customer ledgers | Not automatically equivalent; classify internal account transfers separately from remittances |
| Categories | No standalone category table found in local schema | Gap; inspect whether categories are encoded in existing transaction fields before adding anything |
| Units | No standalone units table found in local schema | Gap; inspect product schema and intended unit conversion semantics |
| Reports | `reports` and `reportCenter` modules | Existing reports; Dakhlak-specific report parity not yet verified |
| Dashboard analytics | Dashboard exists | Existing dashboard; compare Dakhlak metrics and aggregation definitions |
| Offline local storage | SQLite + inbox/outbox/link model | Reuse; preserve queued writes and current sync conflict rules |
| LAN database server/client | No matching module found in React Native app | Not part of current target; do not reproduce without a concrete need |
| Cloud backup | Existing local backup/export facilities | Reuse only the HesabKetab backup flow; never call Dakhlak backup endpoints |

## Important implementation decision

Do not clone the current app into another package or change its app identity yet. The existing `app-rn` code is already the HesabKetab React Native app and already talks to the correct Supabase project. The conversion work is therefore a controlled feature-parity effort: adapt the Dakhlak-specific workflows and visual assets into this isolated branch, without replacing the established auth, database, or sync foundation.

## Next implementation sequence

1. Inspect the local table definitions and CRUD screens for products, account transactions, and transaction items.
2. Inspect the supplied Dakhlak asset bundle and record the screen/asset inventory.
3. Define a reviewed field-level mapping for products, invoices, categories, units, journals and transfers.
4. Implement one complete missing feature at a time in this branch, with manager/employee access rules and tests.
5. Run typecheck/tests and security scans. Do not build an APK until the user explicitly requests it.

## Safety

- `react-native-port` and the production HesabKetab app remain untouched.
- No Supabase schema, RLS, Auth, Edge Function or production data was changed by this audit.
- No Dakhlak server host, key, auth route or backup endpoint is used.
- No APK was built.
