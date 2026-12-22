# Cash and remittance settlement reconciliation audit — 2026-12-22

Branch: `dakhlak-conversion`

## Executive decision

**Cash and remittance settlement are not yet fully reconciled or approved as financially authoritative.** The source contains useful separate views for party settlement, broker account balance, center physical cash, broker physical cash, and counted daily cash. They must remain separate. Several concrete source-level inconsistencies and recovery gaps remain; do not hide them with a single combined balance or automatic ledger repair.

This is a source audit of the conversion branch and checked-in migrations. No live account, production database, or real transaction was queried or modified.

## What is currently implemented

- Local cash counts are stored by scope (center/broker), broker and currency. Opening/closing history is separate from party settlement ledgers.
- Local center cash movements are generated only from explicitly classified cash-affecting records. Center exchange trades have signed BUY/SELL cash legs; broker-linked trades are excluded from center cash.
- Payment/expense cash attribution can be explicitly classified. New records default to unspecified; unspecified entries do not silently alter the physical-cash estimate.
- Customer and broker account balances/statements aggregate their respective party ledgers and eligible operational records. Account-to-account transfers create equal-and-opposite party-ledger rows in a transaction; they do not create payment rows or physical cash movements.
- Remittance status transitions create/remove remittance-scoped customer/broker postings. Outgoing sender/customer fee, outgoing broker commission, and forwarding broker fee are distinct concepts and must not be netted together without verified rules.
- Center and broker physical cash are calculated by separate server RPCs. Broker daily close reads the broker physical-cash RPC; center close reads the center cash RPC. Daily movement shown from local rows is informational and may differ from server-authoritative movement.
- Offline center cash is explicitly an estimate: it cannot include server-only opening balances or activity on other devices not yet synced.
- A branch-only center-cash SQL migration excludes PAID incoming remittances with a canonical forwarded broker UUID from center payout deduction, avoiding the known current-record double subtraction. It is **not deployed**; legacy rows without canonical forwarded UUID remain unresolved.

## Confirmed issues / open risks

### 1. Broker physical cash payment signs are reversed

The app labels broker payment type RECEIVE as money the center receives from the broker and records the broker ledger leg as negative. PAY is money the center pays to the broker and records a positive broker ledger leg. The broker settlement RPC follows those signs, but the current `get_broker_physical_cash_balances()` migration adds RECEIVE and subtracts PAY. This reverses the broker physical-cash movement and affects the broker physical-cash display and broker daily close, which use that RPC.

**Disposition:** high-priority server-side correction required. Do not hand-edit/deploy production SQL. Use the reviewed Supabase migration workflow and a non-production database with tests for RECEIVE/PAY, linked/unlinked payments, edit/delete and daily close.

### 2. Customer-originated remittance fee ownership is unclear

The center cash RPC includes fees for all PAID remittances, while broker physical cash does not clearly attribute customer-originated outgoing fees to a broker. This can make center/broker cash ownership inconsistent. Broker commission credited to a broker ledger is not automatically physical cash; it may be a receivable/commission accrual.

**Disposition:** require explicit confirmation of who receives each fee and when it is physically settled. Keep sender fee, broker commission, forwarding commission and cash handoff distinct.

### 3. Forwarded incoming payout attribution has a partial branch correction

For current rows with a canonical forwarded broker UUID, a branch-only migration excludes the payout from center cash while broker physical cash assigns it to the forwarded broker. It does not safely resolve legacy forwarded rows without canonical UUID.

**Disposition:** do not infer canonical identity from device-local integer IDs. Require reviewed legacy mapping/backfill evidence and SQL regression cases. Migration is not deployed.

### 4. Broker RECEIVE/PAY RPC correction is not implemented

The source audit found the sign contradiction described above. There is no deployed fix and no non-production PostgreSQL behavioral test result.

### 5. Remote terminal remittance status can succeed before local posting fails

The server status is updated first to protect concurrent pay/cancel attempts; local SQLite ledger side effects follow. If the remote update succeeds and the local transaction fails, the server can be terminal while local postings are missing or stale. A post-merge audit now reports possible missing/mismatched/duplicate PAID postings but is read-only and does not repair.

**Disposition:** recovery needs semantic posting identities and idempotent repair. Do not simply insert rows based on existence checks.

### 6. Existing remittance reconciliation checks are not strong enough for automatic repair

Some PAID paths check whether a row exists by remittance ID/description, but do not verify broker/customer, currency, signed amount and date. An incorrect existing row can suppress a needed repair. Multiple legitimate posting roles can share a remittance ID, so a global unique constraint on remittance ID would be unsafe. Cancellation currently removes all customer/broker rows for that remittance ID, including forwarding rows; any replacement reconciler must preserve this defined scope.

**Disposition:** compare the complete semantic tuple (source ID, posting role, party identity, currency, signed amount, date), report conflicts, and require an explicit policy for duplicates and CANCELLED cleanup before enabling writes.

### 7. Forwarded PENDING remittance edit can leave stale forwarded postings

A manager can edit principal/currency after forwarding while PENDING. The edit path preserves forwarded broker principal/fee ledger rows but does not recalculate them, so the forwarded principal row can retain old amount/currency.

**Disposition:** safest immediate rule is to require unforward → edit → re-forward, unless product rules explicitly define an atomic recalculation. Never overwrite a separately negotiated forwarding commission from the outgoing broker commission field. This behavior is not yet changed.

### 8. Broker-to-broker account transfer server summary gap

The client historically wrote broker transfer rows with `remittance_id=0`. The server broker account-balance RPC accepts null/empty non-remittance rows or rows linked to PAID remittances, so zero-sentinel transfer legs can be omitted from server summary even though they appear in local statements. A branch-side local correction to use NULL and a migration for legacy zero values have been recorded elsewhere; server-side reconciliation remains a separately reviewed task. These transfer rows are not automatically physical cash.

## Reconciliation rules to preserve

1. Show separate values for center physical cash, broker physical cash, customer/broker settlement balance, and counted cash. Label source and freshness.
2. A physical count is a counted fact; the difference from book cash is a variance, not an automatic ledger transaction.
3. PAID/CANCELLED status must not be treated as proof of physical cash handoff without the relevant payer/receiver and cash attribution.
4. Remittance principal, sender fee, broker commission, forwarding commission, broker settlement and physical cash must remain separate posting roles.
5. Do not add generic account transfers to physical cash unless an explicit cash movement is recorded.
6. Never combine local outbox deltas with server totals unless the sync contract proves they are not already represented; otherwise duplicate counting is possible.
7. Keep offline cash values marked as estimates when remote opening balances or other-device activity are unavailable.
8. Reconciliation should first be read-only, emit missing/mismatched/duplicate findings, and only become repair-capable after idempotency and conflict rules are approved.

## Required scenario tests before sign-off

- Center opening → first close → next-day carry-forward with both positive and negative counted variance.
- Multiple currencies and center/broker scopes on the same date; edit an existing close.
- Broker RECEIVE and PAY individually, with correct broker physical-cash signs; linked/unlinked payments; edit/delete; then daily close.
- Outgoing remittance from center, broker and customer senders; PENDING/PAID/CANCELLED; sender fee currency distinct from principal currency.
- Incoming remittance paid by center, origin broker or forwarded broker; canonical and legacy identity cases; payout currency distinct from principal.
- Forwarded PENDING edit of principal/currency and forwarding commission; unforward/edit/re-forward path.
- Server terminal status succeeds while local ledger transaction fails; restart and merge; read-only audit detects missing, wrong-party, wrong-sign, wrong-currency, wrong-amount, wrong-date and duplicate postings.
- Broker-to-broker transfer local statement vs server account summary; prove it does not enter physical cash unless explicitly classified.
- Offline pending outbox + remote server snapshot, ensuring no double counting.

## Scope / safety

This document records source-level findings and decisions only. No cash calculation, remittance posting behavior, production SQL, Supabase schema/RLS/function, live data, or APK was changed. The existing branch-only forwarded-incoming center-cash migration remains undeployed. Full reconciliation sign-off is **blocked** on the issues and scenario tests above.
