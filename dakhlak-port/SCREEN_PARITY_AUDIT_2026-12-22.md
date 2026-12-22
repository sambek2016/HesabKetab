# Dakhlak screen and workflow parity audit — 2026-12-22

Branch: `dakhlak-conversion`
Evidence reviewed: supplied base APK + ARM64 split binary inventory, `dakhlak-port/REVERSE_ENGINEERING_NOTES.md`, `dakhlak-port/IMPLEMENTATION_AUDIT.md`, and the current `app-rn/App.tsx` screen dispatcher/menu.

## Important boundary

The supplied Dakhlak package is a compiled Flutter/Dart application, not an editable Flutter project. Route strings and assets prove that feature areas exist in the binary; they do not reveal complete field validation, posting rules, role behavior, error states, or all screen transitions. This audit therefore distinguishes a visible React Native screen from verified behavioral parity. No claim of full parity is made.

## Screen / feature matrix

| Dakhlak area identified in APK | React Native branch evidence | Status |
|---|---|---|
| Authentication / profile | Existing AuthGate, role/profile/device logic; local-only branch startup | Partial; Dakhlak-specific UI/flows not proven |
| Accounts / balances | BalanceScreen, customer and broker ledgers, transfers, cash counts | Partial; account taxonomy and authoritative cash reconciliation differ / remain open |
| Currencies / rates | ExchangeScreen, exchange_rates and rate_history | Implemented foundation; exact Dakhlak precision/rate rules unverified |
| Exchanges | ExchangeScreen BUY/SELL, customer/broker association, pair-aware reports | Partial-to-substantial; exact workflow parity unverified |
| Journals | No journal screen, journal_entries or general_journal table found | Missing; audit_logs and party ledgers are not a general journal |
| Products | ProductsScreen, existing products table, list/search/create/edit and stock summary | Partial; full Dakhlak fields, category/unit semantics and stock movement rules unverified |
| Sales invoices | InvoicesScreen, sales creation/history/detail/print, line-unit snapshots | Partial; purchase/supplier invoices and full lifecycle are not supported |
| Transfers | Customer/broker account transfer handlers and remittance forwarding | Partial; Dakhlak transfer variants and semantics not confirmed |
| Categories | Expense category is free text; no category master screen/table confirmed | Missing as a managed master-data feature |
| Units | Product unit label and invoice line unit snapshot | Partial; no verified unit catalog/conversion rules |
| Reports | ReportsScreen, product sales report, CSV exports | Partial; Dakhlak report catalog/formulas and dashboard KPI parity not established |
| Dashboard analytics | Dashboard exists | Partial; source KPI formulas not confirmed |
| Offline / local database | SQLite local store and offline-first startup | Partial; Dakhlak's LAN database server/client behavior is intentionally not replicated |
| Cloud backup / restore | Local JSON backup/restore and legacy SQLite import | Different implementation; not Dakhlak cloud backup parity |
| LAN database server/client | No matching React Native workflow | Out of scope for the approved offline-first target |

## Current React Native navigation inventory

The current screen dispatcher has dedicated screens/groups for: customers, brokers, exchange, remittances, payments, expenses, reports, balance, reminders, activity, backup, cloud inbox (online mode only), report center, settings, invoices, products, about, appearance, PIN settings, device management, employees, and support.

The following are not evidence of full Dakhlak parity:
- `parties`, `reportCenter`, and `settings` are navigation groups, not independent accounting engines.
- Product/invoice tables existing in SQLite do not prove every Dakhlak purchase/sales workflow.
- `audit_logs`, `customer_ledger`, and `broker_ledger` do not replace a standalone double-entry journal.
- A transfer between account ledgers is not necessarily a physical cash transfer or equivalent to every Dakhlak transfer type.

## Prioritized unresolved parity work

1. **General journal:** obtain real Dakhlak journal screen examples and define debit/credit, posting lifecycle, reversals, account chart, and balancing constraints before schema/code.
2. **Purchase invoices / suppliers:** requires separate supplier identity and payable ledger; customer_id/customer receivables must not be repurposed.
3. **Managed categories and units:** confirm hierarchy, localization, conversions, and historical snapshots before adding master tables.
4. **Transfer taxonomy:** compare each Dakhlak transfer flow and identify whether it moves account balance, broker ledger, cash, remittance principal, or fees.
5. **Reports/dashboard:** obtain representative Dakhlak outputs and formula examples; do not infer financial KPI formulas from labels.
6. **Screen-level behavior:** compare field-by-field forms, validation, permissions, edit/delete rules, print/export, empty/error states, and navigation against a running Dakhlak app or screen recordings.

## Acceptance evidence needed

For each workflow, retain: screenshots/video of the source screen, representative input and output examples, expected ledger/cash effects, role-specific access behavior, and a reproducible test. A route name or APK string alone is insufficient.

## Safety / scope

All findings are source-level only. No APK was built. No main branch, production server, Supabase production schema/RLS/auth/data, or Dakhlak service endpoint was changed. Continue implementation only on `dakhlak-conversion`.
