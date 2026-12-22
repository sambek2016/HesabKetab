# Offline cash movement source and duplication audit — 2026-12-22

## Source inventory
A read-only review of all `INSERT INTO local_cash_movements` call sites in `app-rn/App.tsx` found three source families:

1. `exchange_transaction`: only unlinked center trades (no customer and no broker) create the two currency-leg movements. Customer-linked trades remain customer-account activity; broker-linked trades remain broker-ledger activity.
2. `payment`: only records explicitly attributed as `CASH` create a center movement. `RECEIVE` increases and `PAY` decreases the center cash estimate. `ACCOUNT` and `UNSPECIFIED` do not create a movement.
3. `expense`: only explicitly cash-attributed expenses in the center-owner scope create a center movement. Employee-owned or broker-scoped expenses are not added to center cash.

No other `INSERT INTO local_cash_movements` call site was found in the checked-in app source. In particular, remittance principal, payout, remittance fee and broker commission do not independently create local physical-cash movements. A remittance `PAID` status remains an accounting/status transition, not proof of physical cash settlement.

## Duplicate and lifecycle observations
- Payment edits delete the old local movement, update the attribution, and insert a replacement movement only when the new method is `CASH`, within the payment save transaction.
- Expense edits similarly delete the old movement and rebuild it only for an explicitly cash-attributed center expense, within the expense save transaction.
- Payment/expense deletion removes both movement and attribution rows in the same database transaction as the source deletion and audit snapshot.
- Exchange trade edits remove prior movement legs before rebuilding movements for the new trade scope; manager-only local deletion removes dependent movement rows.
- Account-to-account transfers intentionally create ledger entries only, not cash movements.

## Limitations
- The local estimate is intentionally partial: it omits unclassified payments/expenses, remittance settlement cash, broker physical cash and remote/other-device activity.
- This audit is source inspection, not runtime cash reconciliation or physical-device validation. It does not prove Dakhlak accounting parity.
- No code, Supabase schema/RPC, production data or APK was changed/built for this audit.
