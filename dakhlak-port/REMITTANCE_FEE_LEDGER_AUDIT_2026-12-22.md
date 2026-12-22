# Remittance fee and broker ledger audit — 2026-12-22

## Existing source behavior

- Remittance `fee` (sender/customer fee) is posted to the outgoing sender customer's ledger in `fee_currency_code` when a sender customer is linked. It is not automatically a center cash movement.
- `broker_fee` on an outgoing remittance is posted as a positive broker-ledger row (`کارمزد صراف حواله ارسالی`) when the remittance transitions to `PAID` locally. The posting uses `broker_fee_currency_code` (falling back to the remittance currency) and the forwarded broker when present, otherwise the original broker. The local transition checks for an existing row with the same remittance and description before inserting.
- A separate fee entered while forwarding (`forwardFee`) is posted as a negative broker-ledger row (`کارمزد صراف حواله پاس‌شده به ...`) for the selected receiving broker at forwarding time. Re-forwarding first removes the prior forwarding-principal and forwarding-fee rows, then writes the new pair transactionally.
- Forwarded principal is a separate negative broker-ledger posting (`حواله پاس‌شده به صراف ...`). It is not a cash movement.
- For incoming remittances, local `PAID` posts a negative broker-ledger payout in the payout currency against the forwarded broker when present, otherwise the original broker. This does not prove a physical cash handoff.
- Editing a forwarded pending remittance deliberately preserves the forwarding-principal and forwarding-fee rows while replacing stale base remittance ledger rows.
- Cancelling a pending remittance removes linked customer and broker ledger rows.
- The terminal posting audit helper is read-only and checks only the PAID-only outgoing broker commission and incoming payout rows. It does not repair records and does not reconcile the separate forwarding-fee row.

## Double-counting and cash boundary

These fee and principal records are broker/customer ledger entries, not `local_cash_movements`. The local physical-cash estimate therefore does not add or subtract them merely because a remittance was marked paid or forwarded. This preserves the distinction between an account posting and evidence of physical settlement.

The outgoing `broker_fee` credit and forwarding `forwardFee` debit are distinct records with distinct descriptions and roles; they must not be silently netted, merged, or reinterpreted without confirmed Dakhlak accounting semantics. Their economic meaning and whether both apply to a given business case remain a parity question.

## Scope and limitations

This is source inspection plus existing static regression-test review, not a runtime reconciliation of actual remittance examples. No posting logic was changed because the business meaning of the two fee fields cannot safely be inferred from field names alone. Confirm with documented Dakhlak examples before changing signs, account ownership, timing, or netting rules. No production server, Supabase schema/RPC, or APK was changed/built.
