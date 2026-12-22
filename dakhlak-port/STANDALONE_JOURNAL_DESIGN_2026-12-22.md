# Standalone journal decision and accounting rules — 2026-12-22

Branch: `dakhlak-conversion`

## Decision

Treat Dakhlak's journal route as a **separate general-journal feature to be implemented**, not as a label for the existing customer/broker subledgers or audit history. The route reference is enough to keep the feature in the parity scope, but it is not enough to infer the original screen's posting workflow or chart of accounts.

**Do not auto-post existing transactions into a new journal yet.** Do not create default accounts, opening balances, debit/credit mappings, or migration entries by guessing. First capture the Dakhlak journal screens and representative real-world examples (including currencies, account names, edit/cancel behavior and expected balances). The original APK is compiled Flutter AOT and provides no editable Dart source.

## Verified current state

- SQLite has party-specific ledgers such as `customer_ledger`, `customer_manual_ledger`, `broker_ledger`, `broker_exchange_ledger`, and `broker_payment_ledger`.
- It has `audit_logs` for recording application mutations.
- It has local cash counts/movements and operational records for payments, expenses, exchange trades and remittances.
- There is no `journal_entries`, `journal_lines`, or `general_journal` table and no standalone general-journal screen.
- Account-to-account transfers currently create equal-and-opposite party-ledger entries in one SQLite transaction. They do not create payment records or physical-cash movements.
- These structures answer different questions. Party ledgers track amounts owed/settled with a party; audit logs record who/what changed; cash movements classify physical cash. None is a balanced, account-based double-entry journal.

## Required journal model (design target; not implemented)

1. **Entry header:** stable ID, journal number, transaction/effective date, description, status (draft/posted/reversed), creator, created/updated timestamps, and optional source type/source ID for traceability.
2. **Lines:** one or more account lines with account ID, currency, debit, credit, optional party/broker/customer reference, memo, and exchange-rate/base-currency fields only if the source workflow requires them.
3. **Chart of accounts:** explicit account code/name/type, parent, active state, and permitted currency policy. Account catalogue and opening balances must come from verified Dakhlak evidence or an approved mapping—not generated guesses.
4. **Posting invariant:** every posted entry must have at least two lines; amounts must be non-negative; each line must be debit XOR credit (not both); and total debit must equal total credit **within each journal currency or in a clearly specified base-currency valuation model**. The currency model must be decided before schema implementation; do not compare unlike currencies as raw numbers.
5. **Atomicity:** header, lines, source linkage and audit event commit in one SQLite transaction. A failed line insert or validation leaves no partially posted entry.
6. **Immutability:** posted entries are not silently edited or deleted. Corrections use a traceable reversal/counter-entry and a replacement entry, subject to confirmed Dakhlak behavior and period rules.
7. **Traceability/idempotency:** operational source postings need a unique source identity and deterministic posting identity so retries do not duplicate journal lines. Manual journals remain distinguishable from generated entries.
8. **Permissions and offline:** manager/employee rights must be verified; local-only operation must work without a server; sync must preserve entry identity and conflict behavior before cloud mode is enabled.
9. **Audit and reporting:** retain actor, action, timestamp and before/after context; expose journal, account activity and trial-balance views only after account, currency and period semantics are agreed.

## Posting boundaries — do not conflate

- A customer/broker balance or manual party-ledger adjustment is not automatically a general-ledger journal.
- A remittance becoming PAID is an operational status and party-ledger event; it does not by itself prove that physical cash changed hands.
- A customer-to-customer or broker-to-broker transfer is currently a pair of party-ledger entries, not a cash movement and not yet a general-journal posting.
- Exchange trade legs, broker commissions, forwarding fees, customer fees and physical cash attribution have distinct current meanings. Do not net or map them into journal accounts until the intended recipient, settlement and currency treatment are confirmed.
- Audit history must never be used as a financial balance source.

## Evidence required before implementation / migration

- Dakhlak journal list, create/edit/detail screens and all journal types.
- Chart of accounts with codes, account types and hierarchy.
- At least one balanced example for each journal type, including multi-currency examples if supported.
- Debit/credit display convention and base-currency/exchange-rate policy.
- Opening-balance entry process and effective date.
- Draft, post, edit, delete, reverse, cancel and period-lock behavior.
- Whether payments, expenses, exchange trades, remittances and party transfers auto-generate journals, and exact account mappings.
- Role permissions and offline/multi-device conflict behavior.

## Acceptance tests once rules are confirmed

- Reject one-sided, negative, zero-only (if prohibited), unbalanced and mixed-currency-invalid entries.
- Concurrent/rapid duplicate submission creates exactly one entry.
- Failure during line creation rolls back the complete entry.
- Posted-entry correction preserves the original and creates a linked reversal.
- Generated posting retries are idempotent.
- Trial balance balances under the approved currency model.
- Source transaction, party subledger, cash attribution and journal can be reconciled without double counting.

## Scope and safety

This is a design decision and source audit only. No journal schema, UI, migration, auto-posting, opening balance, production/Supabase change, or APK build was made. Continue on `dakhlak-conversion` only after source examples and posting mappings are confirmed.
