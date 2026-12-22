# Dashboard KPI definitions and accounting boundaries — 2026-12-22

Branch: `dakhlak-conversion`

## Current dashboard state

The current `Dashboard` component is navigation/status-oriented. It shows user identity/role and server connectivity, then module navigation. It does not calculate exchange-house financial KPIs. Do not claim the dashboard already provides verified financial analytics.

## KPI inventory: safe definitions from current data

| KPI | Proposed definition | Currency / period rule | Current status |
|---|---|---|---|
| Exchange transaction count | Count of eligible BUY + SELL exchange transaction rows | Selected date interval; use same employee/manager visibility filter as source rows | Derivable; not currently a dashboard KPI |
| Buy / sell turnover | Sum `foreign_amount` and corresponding `afn_amount` (or counter amount) separately for BUY and SELL | Group by currency pair and direction; never sum unlike currencies | Existing exchange screen/report has pair-wise turnover; not a cash balance |
| Realized FX result | Weighted-average cost basis by source/counter currency pair; recognize only matched quantity on SELL rows within selected interval | Process eligible history through report end date to establish inventory; report each pair in its counter currency | Existing report helper `calculateWeightedFxProfit`; not an overall business profit |
| Unmatched sold quantity | SELL quantity exceeding available recorded BUY inventory under the weighted-average model | Per currency pair and report period | Existing report output; show beside realized result so unsupported sales are visible |
| Paid remittance fee income | Sum positive `fee` for PAID remittances | Group by `fee_currency_code`; date interval and role/ownership scope | Existing report summary; fee ownership/cash settlement still requires confirmation |
| General expenses | Sum expense `amount` | Group by expense currency; date interval and owner scope | Existing report summary |
| Fee less general expenses | Paid remittance fee income minus general expenses | Only within the same currency; label exactly as a limited subtotal | Existing report value; **not** consolidated net profit |
| Broker commission allocation | Sum qualifying broker-ledger commission postings by broker and currency, preserving posting sign/role | Per broker and currency; selected date interval | Existing report section/export; not proof commission was physically received |
| Employee fee/expense subtotal | Employee-attributed PAID remittance fees minus employee-owned expenses | Per employee and currency; date interval | Existing report/export; not payroll profit or full employee profitability |
| Operational activity rows | Categorized payments, exchange trades, non-cancelled remittances and expenses | Keep as separate categories; do not add all raw amounts into one total | Existing activity report; not cash-on-hand |

## KPI formula notes

### Turnover

For each pair (P = (sourceCurrency, counterCurrency)):
- Buy source volume = sum source quantity for BUY rows in P.
- Sell source volume = sum source quantity for SELL rows in P.
- Counter-side volume is separately summed from the recorded counter amount for the same direction.
- Count each transaction once. Never combine AFN, USD, EUR, etc. into one unlabelled total.
- Turnover measures recorded exchange activity, not available cash, settlement, or profit.

### Realized weighted-average FX result

For each currency pair, maintain inventory quantity and weighted-average cost using qualifying BUY rows through the report end date. On each SELL, match at most the available inventory quantity. Recognize:
`(counter-currency units per source unit on sale - weighted-average counter-currency cost per source unit) × matched source quantity`.
For AFN counter pairs, the stored rate is counter units per source unit. For non-AFN cross pairs, the current helper inverts the displayed rate. Unmatched sale quantity is reported separately and must not be counted as realized profit. This is the existing helper's model, not an independently confirmed Dakhlak formula.

### Fee subtotal

`fee less general expenses = paid remittance fee income - general expenses`, computed separately per currency. It excludes broker commissions, realized FX result, unrecognized/unsettled fees, and any other income/expense class. Do not rename it “net profit”.

## Do not add these dashboard KPIs yet

1. **Cash available / cash in hand:** center and broker physical-cash calculations have unresolved attribution/sign issues; offline center balance is only an estimate without server opening balances and other-device activity.
2. **Total business profit / net profit:** no approved consolidated accounting policy exists to combine realized FX result, fee income, broker commission, general expenses and any unpaid/unsettled amounts.
3. **Total customer or broker balance across currencies:** unlike currencies cannot be added; party settlement balance is not physical cash.
4. **Remittance cash paid/received total:** status alone does not prove physical handoff, and payer/forwarded broker/fee ownership cases remain unresolved.
5. **Outstanding receivables/payables, supplier balances or purchase liabilities:** supplier/payables model is not implemented.
6. **Daily net cash flow or cash variance as income:** count variance is a reconciliation difference, not automatically profit or a ledger posting.

## Dashboard presentation requirements if implemented later

- Default to a clearly labelled date range (e.g. today / current month / custom), with explicit timezone/date semantics.
- Show each currency separately; pair-dependent measures show source and counter currency together.
- Show data freshness/source: local-only estimate, synced server value, or report over currently loaded rows.
- Respect manager/employee data visibility and assigned-broker scope identically to the underlying report queries.
- Keep turnover, realized FX result, fee income, broker commissions, expenses, settlement balances and physical cash in distinct cards/sections.
- Display unmatched sale quantity and reconciliation warnings adjacent to any affected KPI.
- Empty or incomplete data must show “not available / incomplete”, not zero.
- KPI cards should link to the supporting detail/report and expose the formula/period.

## Evidence and implementation boundary

- Current Dashboard source shows user/role, server-online status and module navigation; no financial KPI calculation.
- Current ReportsScreen calculates activity, fee/expense subtotals, broker commission allocation, employee fee/expense subtotals and weighted-average FX result.
- `calculateWeightedFxProfit()` in `app-rn/accounting.ts` maintains inventory per currency pair, matches SELL against prior BUY inventory, and separates matched from unmatched quantity.
- Existing pair-wise turnover and report CSV exports cover loaded/filtered records; they do not constitute complete settlement reconciliation or physical-cash proof.
- Dakhlak's exact dashboard formulas remain unverified because the supplied APK is compiled Flutter AOT and does not provide editable source/business rules.

This document defines a conservative candidate KPI contract only. No dashboard UI, financial formula, SQL query, schema, server function, production data, or APK was changed. Implement only after Dakhlak screenshots/expected examples and the remaining cash/fee accounting policies are confirmed.
