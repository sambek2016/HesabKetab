# Dakhlak → HesabKetab conversion workboard

Branch: `dakhlak-conversion`

## Current user-approved scope
- Prioritize **the complete Dakhlak exchange-house (صرافی) feature set only**. Defer unrelated retail/product/invoice modules. Include currency/rate management, buy/sell exchange transactions, cash and currency balances, broker/customer exchange ledgers, payments/receipts, remittances and transfers where they are part of exchange operations, reconciliation, exchange-specific reports/exports, permissions, offline sync, and dashboard summaries. Confirm each workflow against the APK evidence and existing HesabKetab data contracts before implementation; do not invent equivalences or change production services without approval.

## Safety boundaries
- Keep `react-native-port` and the existing HesabKetab app untouched.
- Do not change the production Supabase schema, RLS, auth, Edge Functions, or data without a separately reviewed need.
- Do not copy Dakhlak API hosts, API keys, auth endpoints, or cloud-backup endpoints into the converted app.
- Use only the existing HesabKetab Supabase client and authorization model.
- Do not build an APK until the conversion and checks are complete and the user asks for the build.

## Source limitation
The supplied Dakhlak base APK and ARM64 split contain compiled Flutter/Dart artifacts and assets, not an editable Flutter source project. The conversion is therefore a separate rebuild using the inspected feature/asset evidence and the existing HesabKetab React Native codebase as the implementation foundation.

## Feature inventory and implementation map

The compiled Dakhlak package exposes references to these feature groups. A route-name reference is evidence that a client feature exists, not proof of its exact workflow or server schema.

| Dakhlak feature group | Conversion target | Status |
|---|---|---|
| Authentication / profile | Existing HesabKetab Supabase Auth + `user_profiles` + approved-device checks, cached offline session/profile, role and module permissions | Existing HesabKetab foundation is reused; no Dakhlak auth service is used. Validate login/device approval and offline recovery on physical devices |
| Accounts | Existing customer/broker balances, statements, manual ledger entries and account-to-account transfers | Core ledgers implemented; Dakhlak account semantics and full parity audit remain open |
| Currencies | Reuse existing HesabKetab `exchange_rates`, `rate_history` and `exchange_transactions` | Manager rate create/edit/delete, employee read-only rates, rate history, and multi-currency trade flow already exist in the React Native foundation; Dakhlak-specific currency catalogue/precision parity and device validation remain open |
| Exchanges | Existing exchange rates/history, BUY/SELL trades, customer/broker links, currency-pair turnover, edit and local-only manager deletion | Core flow implemented; detailed Dakhlak parity and device validation remain open |
| Journals | Customer/broker/remittance/payment/trade ledgers and local audit history | Ledger postings exist; a standalone Dakhlak journal module is not yet mapped or implemented |
| Products | Out of current approved scope | Deferred. Do not expand or validate retail/product features during the exchange-house conversion |
| Invoices | Out of current approved scope | Deferred. Existing code remains on the conversion branch but is not part of the exchange-house completion target |
| Transfers | Remittances plus customer-to-customer, broker-to-broker and cross-account transfers | Core paths implemented with balanced ledger entries; other Dakhlak transfer types still need APK confirmation |
| Categories | Existing expenses use a text category field | Dedicated category master/list management is not implemented; confirm whether Dakhlak requires it |
| Units | Out of current approved scope | Deferred with the retail/product module |
| Reports | Exchange profit/loss, remittance fees, expenses, broker fees and exchange-trade export | Partial; currency-wise turnover, full settlement/reconciliation and Dakhlak report parity remain open |
| Dashboard analytics | Existing dashboard is navigation/status-focused | Exchange-specific financial KPIs and analytics are not implemented; calculations must be validated before adding |
| Local SQLite / offline use | Local-only owner startup, SQLite exchange workflows, local media, backup/restore, counted cash and classified cash movements | Core offline foundations implemented; complete airplane-mode/device verification and authoritative reconciliation remain open |
| LAN database server/client | Not assumed to be part of HesabKetab; assess separately before deciding whether to reproduce | Not planned yet |
| Cloud backup | Use HesabKetab backup/export only | Full local device backup/restore exists; remote cloud backup parity is deferred and no Dakhlak endpoint is used |


## Exchange-house parity audit (current code inspection)
- Existing React Native exchange screen supports currency buy/sell rates, rate history, buy/sell trades, customer or broker association, trade search/filter/detail/edit, and export. Employee access is scoped to owned customers / assigned broker with a center-vs-own view; rate editing is manager-only.
- Added an exchange-turnover summary grouped by currency pair, showing gross buy and sell quantities on both sides of each pair. It explicitly labels the values as recorded trade turnover, not cash-on-hand or available balance. Commit: 028aac8fc64f37b0b64cb822d6f4ef063b8a8dc6.
- Rate deletion is now guarded: currencies referenced by any exchange trade (source or counter side) or with rate-history rows cannot be deleted; the UI directs managers to edit the rate instead. This prevents erasing rate history alongside an existing currency. Commit: 46bd1e68d9ae272c2c80284c94196c5caa707b33.
- Local SQLite already has exchange_rates, rate_history, exchange_transactions, broker_exchange_ledger, broker_payment_ledger, customer_ledger, remittances, and payments.
- The inspected exchange schema currently stores trade counter-currency and amount but does not show a dedicated per-currency cash account, opening/closing cash balance, or reconciliation table. These must be validated against Dakhlak workflows and HesabKetab server contracts before implementation; do not derive a cash balance by simply summing unrelated customer/broker/remittance records.
- Broker exchange entries are written as two currency legs for a trade. Verify their sign convention, payment settlement behavior, edit/delete reversal behavior, and sync mapping before treating them as a complete broker statement.
- Sync inspection: manager sync includes exchange_rates, rate_history, exchange_transactions, broker_exchange_ledger, and broker_payment_ledger. Employee sync includes exchange_transactions and broker_exchange_ledger but not rate tables; employee trade upload is filtered to the assigned broker or an owned customer. Broker references are resolved through canonical broker identity links, not by assuming device-local numeric IDs are globally stable. Customer-linked trade sync depends on the linked customer record already having a cloud link.
- Customer association on an exchange trade is currently a foreign-key association in exchange_transactions; the inspected saveTrade flow does not create a customer_ledger posting for that trade. Confirm whether Dakhlak expects a separate customer exchange statement or settlement entry before adding one; do not silently post to the general customer receivable ledger.
- Latest branch CI: workflow run for commit 17d65d1b1b71eb3cf737e3f6ca4b2a677db28bf1 completed successfully. This confirms that CI run only; it is not device, accounting, or end-to-end sync validation.

## Implementation sequence
1. Inspect existing HesabKetab tables, local SQLite schema, role checks, and sync contract.
2. Extend the isolated `app-rn` conversion branch while retaining the existing HesabKetab Supabase client and auth/sync foundation.
3. Implement feature groups in small increments, validating manager and employee/broker permissions independently.
4. Complete the exchange-house audit before adding tables or changing accounting behavior: verify cash-on-hand by currency, opening/closing balances, broker/customer settlements, and reconciliation requirements against APK evidence and the existing server contract. Existing exchange_transactions and broker_exchange_ledger are not by themselves proof of a cash-account ledger. Do not infer or fabricate cash balances from sales, remittances, or customer receivables. Then implement only the verified exchange gaps.
5. Run type checks, unit tests, source scans for legacy Dakhlak hosts, and packaged-artifact scans before release. The checks workflow is configured to include `dakhlak-conversion`.

## Acceptance criteria
- No Dakhlak backend host, API key, auth endpoint, or backup endpoint is used.
- All remote data access goes through the existing HesabKetab Supabase project.
- No service-role/secret key is shipped in the app.
- RLS, device approval, manager/broker permissions, and broker assignment remain enforced.
- Offline writes remain queued safely and are not discarded on sync rejection.
- Every implemented screen has a verified data mapping and role-specific test coverage.
- No APK build is triggered before the user requests it.


### Broker settlement and exchange-ledger audit (2026-12-21)

- Verified the broker statement and balance queries combine three distinct sources by currency: remittance ledger (excluding pending/cancelled remittances), two-leg exchange ledger, and broker payment ledger. Legacy fallback rows are included only when a corresponding ledger row does not exist, preventing ordinary duplicate counting.
- Verified exchange trade posting signs in the local ledger: BUY posts positive source currency and negative counter currency; SELL posts negative source currency and positive counter currency. Broker payments use the complementary convention: RECEIVE from a broker is negative for the broker balance, PAY to a broker is positive. This is internally consistent with the current ledger convention, but still needs comparison with Dakhlak's original statement semantics before declaring full parity.
- Editing an exchange trade runs in a SQLite transaction: it updates the parent trade, deletes its old broker-exchange legs, and recreates the two legs using the edited amounts/rate/date. SQLite sync triggers enqueue the affected parent and ledger rows. A later local-only manager delete path was added: it atomically removes the trade and dependent broker/cash legs while preserving an audit snapshot; it is not exposed in server mode.
- Broker statement rows are sorted newest-first for display; the running balance window is calculated chronologically per currency, so each row's balance-after is chronological even though the list is reverse chronological.
- Cross-currency conversion helper and tests were inspected. The displayed convention is AFN per source unit when the counter is AFN, otherwise source units per one counter unit; the conversion helper and weighted-profit calculation invert/divide consistently for cross-currency pairs. Existing accounting tests cover AFN and cross-currency examples.
- Remaining limitation: broker balances may be server-authoritative when remote rows exist; do not change local/server merge semantics without proving how pending local outbox deltas are represented, as naïvely adding both sides can double-count synced movements.
- Validation: GitHub Actions run 50874540192 for commit 86e06aafee7321611c308b08cae92096e76eabff completed successfully. This validates the configured CI workflow only, not live multi-device accounting or Dakhlak parity.


### Daily cash closing parity audit (2026-12-21)

- Inspected the checked-in SQL migrations defining `get_center_cash_balance()` and `get_broker_physical_cash_balances()`. These are server-authoritative calculations over synced financial records and opening balances; center cash explicitly excludes broker-scoped payments/exchange legs/expenses, while broker cash attributes customer-linked payments, broker exchange legs, remittance flows/fees, expenses and opening balances to the canonical broker identity.
- Found a material mismatch in the app's daily-close helper: center closing already read the server RPC, but broker closing independently summed local broker/remittance ledgers. That local sum omitted customer-linked cash payments and broker expenses and could diverge from the physical-cash balance shown elsewhere, especially around offline sync/attribution.
- Fixed broker daily closing to call the same `get_broker_physical_cash_balances()` RPC used by the broker physical-cash screen and select the row by canonical broker UUID and currency. It now fails visibly on RPC/shape errors rather than silently using an incomplete local sum. Commit: 11af67dfe991d009ccad532b17a909779b55cde6.
- Center daily closing remains based on `get_center_cash_balance()`; no production schema/RLS/function/data changes were made. This code change only changes the client-side source of broker closing balance.
- Still requires runtime verification with approved admin/employee accounts, multiple currencies, offline pending outbox records, and actual counted cash. No live data was accessed or modified as part of this source audit.


### Offline center-cash accuracy guard (2026-12-21)

- The online center balance uses `get_center_cash_balance()`, whose current migration includes server-side `daily_cash_openings`. The offline fallback instead recomputes from locally cached payments, exchange trades, remittances and expenses; it cannot read server-only opening balances and cannot include other devices' not-yet-downloaded changes.
- This means the offline fallback is useful as a local movement estimate, but it must not be presented as the authoritative physical cash balance. Added an explicit amber warning to the manager and employee center-balance panels while the app is offline. The warning identifies omitted server opening balances and activity from other devices. Online mode clears the warning and continues to use the server RPC.
- Commit: 0fddf6e79d6bcd9fd2a6c8eb55af64c36be93ad6. No schema, RLS, production data, or server function changed.
- Remaining: consider a deliberate server-snapshot cache with freshness/version metadata if reliable offline physical-cash display is required; do not simply add a local opening row or combine remote totals with local outbox sums, because that can double count movements.


### Remittance fee attribution audit (2026-12-21)

- Compared the client remittance lifecycle with the checked-in server cash-balance migrations. Outgoing center-originated remittances add the principal to center cash while pending/paid; outgoing broker-originated remittances add principal to the responsible broker cash; incoming paid remittances deduct the destination payout from the paying broker/center. Cancelled remittances are excluded. This matches the broad payer/cash-flow intent in the current code, but still needs account-backed scenario tests.
- Found an unresolved fee-attribution inconsistency in the server SQL: `get_center_cash_balance()` (latest definition in migration 0056) adds `fee` for every PAID remittance, without restricting sender party or customer linkage. By contrast, `get_broker_physical_cash_balances()` only adds outgoing fees for unlinked broker-sender remittances (`sender_customer_id <= 0`, sender party BROKER). Therefore a paid customer-originated outgoing remittance fee can be added to center cash even though its principal is excluded from center cash and the broker physical-cash function does not attribute that fee to a broker. This may misstate cash ownership; exact intended fee recipient must be confirmed before changing the calculation.
- `broker_fee` is separately credited to the broker account ledger when an outgoing remittance is paid, but is not included as physical cash in the broker cash RPC. That distinction may be correct if it represents commission receivable rather than cash actually handed over; do not add it to cash without confirming settlement semantics.
- No SQL migration, production function, schema, or live data was changed. No fix was applied because the fee recipient/settlement semantics are not sufficiently established from client code alone.
- Required verification scenarios: (1) center sender with center payer, (2) broker sender with center payer, (3) broker sender with broker payer, (4) customer sender assigned to a broker, (5) forwarded incoming remittance, each across PENDING/PAID/CANCELLED and with fee currency different from principal/payout currency. Reconcile cash-on-hand separately from broker account receivable/payable.


### Forwarded incoming remittance cash attribution audit (2026-12-21)

- Confirmed a center/broker cash attribution gap by comparing the latest center RPC definition (migration 0056) with the later broker physical-cash RPC (migration 20261218132000). The center RPC subtracts every PAID INCOMING remittance's `payment_amount` from center cash, without checking `forwarded_broker_uuid` or payer party type. The broker RPC separately subtracts a PAID INCOMING remittance from `coalesce(forwarded_broker_uuid, broker_uuid)`.
- The client forwarding flow writes `forwarded_broker_id` for a forwarded remittance, and the employee payment authorization explicitly permits the assigned forwarded broker to mark manager-created incoming remittances paid. Thus, for a forwarded incoming remittance paid by a broker, current server calculations can subtract the same payout from both center cash and broker cash. This is a concrete attribution inconsistency, not just a theoretical fee question.
- No fix was applied yet: the intended treatment of legacy incoming rows and the exact canonical UUID mapping/rollback behavior must be verified before changing the center RPC. The center function's security and opening-balance logic should remain intact.
- Required regression cases: (1) incoming paid by center with no forwarded broker => center decreases once; (2) incoming forwarded and paid by broker => that broker decreases once and center does not; (3) incoming not forwarded but broker-originated => payer attribution follows the recorded payer; (4) pending/cancelled incoming => no payout cash deduction. Test multiple payment currencies and ensure no double counting with broker ledger rows.
- Audit only: no migration deployed, no production schema/function/data changed.


### Forwarded-remittance sync identity guard (2026-12-21)

- Found a parity gap between the full-table upload path and outbox upload path. The outbox path already deferred a forwarded remittance when `forwarded_broker_id` had no `canonical_broker_links` mapping; the full-table path previously uploaded the row without `forwarded_broker_uuid`, even though server-side employee settlement authorization checks the canonical UUID.
- Fixed the full-table upload path in `app-rn/App.tsx`: if a forwarded recipient has no canonical broker UUID, the row is now deferred (counted as waiting) rather than uploaded with incomplete recipient identity. Once the broker mapping exists, the next sync can upload the complete record. No change to server authorization or financial amounts.
- Confirmed the separate center-vs-forwarded-broker incoming payout attribution overlap remains unresolved in server SQL (center RPC deducts all paid incoming remittances; broker physical cash RPC deducts forwarded incoming remittances from the forwarded broker). This requires a carefully scoped future server migration and regression tests; not changed here.
- No production Supabase schema, function, RLS, or data changed. No APK built.


### Forwarded incoming payout center-cash correction (branch only, 2026-12-21)

- Applied the narrowly scoped correction to the checked-in center cash RPC definition: paid INCOMING remittances with a non-empty canonical `forwarded_broker_uuid` are excluded from the center payout deduction. The broker physical-cash RPC already deducts that payout from the forwarded broker, so this removes the confirmed double deduction for current canonical forwarded records.
- Added a new migration file `supabase/migrations/20261221120000_center_cash_excludes_forwarded_incoming_remittances.sql` on `dakhlak-conversion` only. It replaces the existing center RPC while preserving its authorization, currency set, opening balances, and other cash-flow clauses. **It has not been deployed.**
- Aligned the offline center cash estimate to exclude paid incoming rows with a local `forwarded_broker_id`; it remains explicitly an estimate and still omits server-only openings/other devices' movements.
- Scope is deliberately limited to rows with canonical `forwarded_broker_uuid`. Legacy forwarded rows missing that UUID need separate reconciliation; no unsafe inference from device-local integer IDs was added.
- No production Supabase schema, function, RLS, or live data changed. No APK built. CI for the implementation commit later completed successfully; SQL regression fixtures and runtime validation remain pending.


### Broker settlement, statement and sync follow-up (2026-12-21)

- Rechecked the local broker payment lifecycle. Creating/editing a broker payment writes the `payments` parent and its `broker_payment_ledger` row in one SQLite transaction; RECEIVE is negative and PAY is positive in the broker account statement. Editing replaces the linked ledger row, and deleting removes both rows atomically. The server-side legacy-payment fallback uses the same signs and is suppressed when a matching ledger row exists.
- Rechecked exchange-trade editing. The parent `exchange_transactions` row is updated in a SQLite transaction, old broker exchange legs are deleted, and the two replacement legs are inserted with the BUY/SELL signs documented above. SQLite triggers enqueue the parent and ledger mutations. The UI still has no hard-delete action for exchange trades.
- Rechecked sync identity handling. Broker child records carry relation references to their parent payment/trade and are uploaded only after required parent links exist. Employee broker-ledger uploads are restricted to the assigned local broker; broker UUID assignment comes from the authenticated employee profile. Manager uploads resolve the local broker through `canonical_broker_links`. Delete tombstones are uploaded for manager-side records; employee-side delete outbox items are deliberately deferred.
- Important distinction retained: the broker directory's account-balance screen calls `get_broker_cash_balances()`, while daily physical-cash closing calls `get_broker_physical_cash_balances()`. The latter includes physical cash attribution such as expenses, customer-linked cash payments and opening cash. Do not merge these totals or silently replace one RPC with the other; they represent different accounting views and need Dakhlak workflow confirmation.
- Revalidated the branch-only center-cash migration against migration 0056: its complete function text is identical except for the added predicate excluding PAID INCOMING rows with a non-empty canonical `forwarded_broker_uuid`. The original function's authorization, `SECURITY DEFINER`, empty `search_path`, currency list, opening-balance logic and all other clauses are preserved. `CREATE OR REPLACE FUNCTION` preserves existing function privileges; no live deployment was performed.
- CI run 50876232224 for branch HEAD `970ef166c8f17050b3f0dd4f6478a802bcf73d1d` completed successfully. Both configured steps, TypeScript check and accounting tests, passed. This workflow has no PostgreSQL integration or device-level sync tests, so the new SQL attribution case remains unverified by automated database fixtures.
- No production Supabase changes, APK build, or main-branch changes were made.
- Remaining verification: account-vs-physical cash semantics in Dakhlak, SQL regression fixtures for forwarded incoming remittances and remittance fee ownership, broker/customer statement reconciliation across multiple devices, and runtime validation of edit/reversal sync under delayed/offline uploads.

### Forwarded-payout migration integrity check (2026-12-21)

- Compared `20261221120000_center_cash_excludes_forwarded_incoming_remittances.sql` byte-for-byte with the latest prior definition in `0056_center_cash_excludes_employee_and_broker_activity.sql` after removing the three-line forwarded-broker predicate/comment. The remaining function text is identical; the change is limited to one predicate in the PAID INCOMING payout deduction.
- Confirmed the copied function retains `SECURITY DEFINER` and an empty `search_path`, matching the original function's security attributes. The migration contains no explicit GRANT/REVOKE statements and does not alter tables, policies, auth, or data.
- Repository tree inspection found no `supabase/tests` or pgTAP test directory. Therefore no executable SQL regression test harness is currently present in this branch; do not claim the SQL function has been integration-tested. The migration remains branch-only and is not deployed.
- Current CI for branch HEAD `122f28d91a9c1d89bd33f4575f39b2c3c17f23d7` completed successfully (workflow run `50876742636`). This is the configured React Native checks workflow, not a database migration test.
- Remaining cash-attribution scenarios still require a disposable/local Postgres environment or a deliberately established SQL test harness: center-paid incoming, forwarded-broker-paid incoming, non-forwarded broker-paid incoming, and PENDING/CANCELLED records across currencies. Fee-recipient semantics also remain unresolved; do not change them by assumption.

### Broker physical-cash attribution follow-up (2026-12-21)

- Re-read the current `get_broker_physical_cash_balances()` definition alongside `get_broker_cash_balances()`. They intentionally answer different questions: physical cash includes customer cash attributed to an assigned broker, expenses, opening cash and remittance payout flows; broker account balance uses broker ledgers/payment ledgers and has separate remittance-ledger anti-duplication rules. Do not merge or substitute these RPCs.
- Confirmed the physical-cash RPC allocates a PAID INCOMING remittance payout to `coalesce(forwarded_broker_uuid, broker_uuid)` and subtracts `payment_amount` in `payment_currency_code`. The center-cash migration now excludes rows with a non-empty canonical `forwarded_broker_uuid`, avoiding the known double subtraction for those current records.
- Legacy forwarded rows without a canonical forwarded UUID remain ambiguous: the center RPC cannot safely infer a device-local forwarded broker ID, and the broker physical-cash RPC may fall back to the remittance's `broker_uuid`. No backfill or inference was added.
- Confirmed the older broker account-balance RPC has additional payer/sender party-type and parent-ledger matching conditions not identical to the physical-cash RPC. These are not necessarily defects because the RPCs represent different balances; they require scenario-backed accounting definitions before edits.
- No SQL behavior was changed in this audit. Production remains untouched.
- Added a source-level regression test for the branch-only center-cash migration. The test verifies the exact predicate location, single occurrence, preservation of the previous function body outside that predicate, and retention of `SECURITY DEFINER` / empty `search_path`. It is a source-structure test, not a live PostgreSQL integration test.
- Latest branch head is `df14e40d1d0a945bad69f88dc2b93bf093b756f1`; React Native checks run `50877187161` was still queued at last inspection. Earlier completed CI for `122f28d9` succeeded; do not treat that as validation of the new test.

### Forwarded-remittance edit and terminal-status audit (2026-12-21)

- Found an edit-path defect: editing a pending remittance deleted every `broker_ledger` row for that remittance, including the principal and fee entries created when a manager forwards it to another broker. Updated the edit path to delete only the base remittance ledger rows while preserving rows whose descriptions identify forwarded principal/commission.
- Found a second edit-path defect: the edit form's broad commission lookup (`LIKE 'کارمزد صراف حواله%'`) could read the forwarded broker's commission as the original remittance commission. Narrowed it to the exact original commission description `کارمزد صراف حواله ارسالی`, preventing the forwarded fee from being copied into the remittance's `broker_fee` field and credited a second time on payment.
- Added source-structure regression tests for both behaviors. These are static guards against reintroducing the query/deletion defects; they do not execute a real SQLite remittance workflow.
- Reviewed terminal transitions: payment first checks authoritative server status and commits the server transition; local paid handling adds the incoming payout or outgoing commission ledger row only when a matching row is absent. Cancellation clears customer and broker ledger rows for the remittance. This is consistent with cancellation removing the forwarded pending liability, while payment preserves forwarded principal/fee rows.
- Reviewed migration `0050_allow_forwarded_remittance_payment.sql`: the employee-side forwarded payment policy and trigger permit the assigned forwarded broker to change only payment status and payer identity for a manager-created pending remittance. They do not allow edits to remittance amount, broker assignment, or forwarding identity during that payment transition.
- CI run `50877630203` passed for the edit-preservation source guard and path correction (TypeScript and accounting tests successful). CI run `50877795118` for the latest commission-lookup guard reached successful TypeScript and accounting-test steps; final job completion was still processing at the time of this note.
- No production database, schema, RLS, or Edge Function was changed. No APK was built.

### Exchange-house financial report audit (2026-12-21)

- Read the report query and presentation in `ReportsScreen`, plus `calculateWeightedFxProfit()`.
- The activity detail is a categorized movement list: payments, exchange trade turnover, remittances, and expenses. It should not be interpreted as a single additive total or cash-on-hand; trade turnover and payment movements are distinct views of activity.
- The report deliberately separates (a) paid remittance fee income, (b) weighted-average realized FX result by source/counter-currency pair, (c) general expenses, (d) broker fee allocations, and (e) employee fee/expense attribution. The summary explicitly avoids summing different currencies and keeps FX result separate from fee income/expenses.
- `calculateWeightedFxProfit()` processes trades through the report end date to establish inventory cost basis, then recognizes realized result only for sales within the selected period. It tracks inventory independently per currency pair, uses the UI rate convention (AFN per source unit for AFN pairs; inverse for cross pairs), and excludes sales beyond recorded inventory from realized profit while showing unmatched quantity separately.
- The displayed “fee after expenses” is remittance fee income less general expenses, not a consolidated net profit after broker commissions or FX profit. Broker fee allocations and FX results are displayed separately. No claim of overall net profit should be made from this figure.
- No report arithmetic change was made: the current labels and sections keep these categories separate, and changing fee ownership or netting broker commission requires confirmed accounting policy and scenario-based tests.
- No live data was queried or modified. This was a read-only code audit.

### Broker cash vs settlement and daily-close audit (2026-12-21)

- Compared the app's broker payment entry semantics, local `broker_payment_ledger`, `get_broker_cash_balances()` (migration 0058), and latest `get_broker_physical_cash_balances()` (migration 20261218132000).
- Confirmed two distinct balances:
  - Broker settlement/account balance includes generic `broker_ledger` entries (including broker-to-broker transfer legs), broker exchange legs, broker payment ledger legs, eligible remittance fallback rows, and broker opening balance.
  - Broker physical-cash balance intentionally derives from cash-affecting payments, unlinked broker trade legs, remittance flows/fees, expenses, and physical opening balance; it does not sum generic broker settlement ledger rows. This avoids treating a settlement transfer as physical cash without explicit cash semantics.
- **High-priority sign inconsistency found (not fixed or deployed):** in the app, a broker payment of type `RECEIVE` is explicitly labelled “دریافت پول از صراف” (center receives money from broker) and its `broker_payment_ledger` leg is stored as `-amount`; type `PAY` is labelled “پرداخت پول به صراف” and stored as `+amount`. The authoritative broker settlement RPC uses those same signs. However, `get_broker_physical_cash_balances()` currently maps `RECEIVE` to positive cash and `PAY` to negative cash. For broker-linked payments this reverses the broker's physical cash movement. The physical-cash card and broker daily closing both use this RPC, so the mismatch can affect both displays/reconciliation.
- This is a source-level accounting contradiction, not a live-data observation. No database query, migration deployment, schema change, or data write was performed. A corrective migration and focused regression tests are required before treating broker physical cash/daily close as verified. Do not deploy the existing migration or make a production correction without the normal reviewed migration workflow.
- Daily cash opening/closing schema was checked: unique scope/date/currency indexes distinguish center vs broker; opening is one-time per scope/broker/currency; closing is unique per date/scope/broker/currency. Employee policies scope reads/writes to their assigned broker and approved device. The app carries the latest previous counted-vs-system difference into the next system closing; existing unit tests cover positive/negative carry-forward examples.
- The daily-close screen's broker system balance is server-authoritative through `get_broker_physical_cash_balances()`; therefore the payment-sign issue above is inherited by broker daily closing. Center cash uses its separate RPC and has a different, correct center-side RECEIVE/PAY convention.
- Follow-up validation needed after a reviewed branch migration: broker RECEIVE/PAY single-entry cases; linked and unlinked customer payments; edits/deletes; sync fallback vs canonical ledger rows; daily close after each movement. PostgreSQL behavioral tests are still absent from this repository.

### Broker-to-broker transfer settlement gap (2026-12-21)

- Followed the transfer action in `BrokersScreen`: it creates two `broker_ledger` rows in one SQLite transaction, with `remittance_id=0`; the source broker gets a negative amount and the destination broker a positive amount. The `broker_ledger` table is part of the sync table list.
- Compared this sentinel with the latest server `get_broker_cash_balances()` definition in migration `0058_fix_broker_cash_remittance_attribution.sql`. Its generic broker-ledger inclusion condition accepts rows only when `remittance_id` is empty/null or a matching PAID remittance exists. A serialized numeric `0` is neither empty nor linked to a remittance, so transfer rows are excluded from the server aggregate.
- The admin broker screen then uses server balances as authoritative per broker (server arrays overwrite the local grouped arrays), so a synced transfer can appear in the local statement but be absent from the server-authoritative account-balance summary. This is separate from physical cash: transfer ledger rows should not automatically enter the physical-cash RPC without confirmed cash semantics.
- **High-priority issue found; not fixed or deployed.** A reviewed server migration should explicitly treat the documented zero sentinel as a non-remittance broker-ledger row (while retaining the origin-device matching and pending/cancelled-remittance protections), with regression tests for both transfer legs, normal remittance rows, and local/server balance reconciliation.
- No live Supabase data was read or changed. Existing settlement and physical-cash RPC definitions were inspected from repository migrations only.

### Customer multi-currency balance and exchange-ledger audit (2026-12-21)

- Reviewed the customer balance summary, customer statement, and broker/center party balance queries.
- Customer balances combine manual ledger, canonical customer ledger, the two currency legs of customer-linked exchange trades, customer payments, and legacy remittance/fee fallbacks. Exchange trades are read directly as two legs; no duplicate customer-ledger trade posting was found in the inspected save path.
- Remittance fallback rows are guarded by `NOT EXISTS` checks against the corresponding canonical customer-ledger principal/fee descriptions, preventing a canonical row and a legacy computed row from being added together. Cancelled remittances are excluded.
- Buy/sell sign presentation is consistent across the balance summary and customer statement: BUY reduces the customer's source currency and increases the counter currency; SELL increases the source currency and reduces the counter currency. Cross-currency legs use `counter_currency_code`, with legacy NULL treated as AFN.
- This was a read-only source audit. No customer ledger data was backfilled or changed. Remaining validation is runtime SQLite coverage for mixed-currency customer trade edits/deletes, remittance canonical-vs-legacy rows, and cross-device sync ID collisions.


### Employee forwarded-remittance settlement sync audit (2026-12-21)

- Traced the employee full-table and outbox upload paths for forwarded remittance settlement. The employee full-table list intentionally does not bulk-upload generic `broker_ledger`; the outbox allow-list does include it, so settlement ledger changes are sent through the outbox path.
- For employee uploads, broker identity is assigned from the authenticated employee profile's canonical `assigned_broker_uuid`, not the device-local numeric broker ID. Relation resolution retains the remittance parent reference and defers rows when the required parent link is unavailable. This is consistent with the server-side forwarded-recipient authorization model, provided the employee profile has the correct assigned canonical broker UUID.
- Forwarded remittance rows are likewise deferred if the recipient has no canonical broker mapping; the full-table admin upload path adds `forwarded_broker_uuid` only after resolving that mapping. This prevents server authorization from receiving an incomplete forwarded-recipient identity.
- No new defect was confirmed in these paths by source inspection. Remaining runtime cases: employee pays a forwarded incoming remittance while offline/online; verify the remittance status and broker-ledger outbox row upload in either order; verify parent-link deferral and retry; verify the resulting broker physical cash and center cash each move exactly once. These require approved test accounts and a non-production Supabase test environment.
- Read-only audit only. No app code, production database, schema, RLS, auth, or financial data changed.


### Sync reliability and latest branch validation (2026-12-21)

- Re-read `app-rn/sync-orchestrator.ts` and its tests. The orchestrator deliberately catches an upload/outbox failure and still attempts the server pull and local merge; if the pull fails, it skips merge. Tests cover upload failure with successful pull/merge, failed pull without merge, and the normal success path.
- This is a useful availability guarantee, but it does not prove that a specific deferred financial row is eventually retried, that parent/child ordering is correct across devices, or that an outbox item is removed only after server acceptance. Those remain integration/runtime checks for broker payments, transfers, and forwarded remittances.
- Verified GitHub Actions for branch HEAD `7d71bbc0929c0284bac85172ec4bcd0a9bf6fcf2`: run `50879674364` completed successfully. The TypeScript check and accounting tests both passed. This validates the configured checks only; there is no PostgreSQL integration, device-level sync, or Dakhlak parity suite in that workflow.
- No source code or database behavior was changed in this follow-up. The two high-priority server accounting issues recorded above (broker physical-cash payment signs and zero-sentinel broker transfers) remain unresolved and require the Supabase CLI migration workflow plus focused database tests. No production changes or APK build.

### Broker payment sign and transfer reversibility cross-check (2026-12-22)

- Re-checked the local broker payment writer against both server-side balance functions. The app writes `broker_payment_ledger.amount = -amount` for `RECEIVE` ("دریافت پول از صراف") and `+amount` for `PAY` ("پرداخت پول به صراف"). The settlement RPC `get_broker_cash_balances()` uses those same signs for its legacy payment fallback. The physical-cash RPC `get_broker_physical_cash_balances()`, however, currently adds RECEIVE and subtracts PAY. This confirms the physical-cash sign reversal against the actual app writer and the canonical broker payment ledger convention; it is not merely a label interpretation. It affects the physical-cash figure and the broker daily close that consumes it.
- Re-checked broker-to-broker transfer creation and statement detail. The UI writes a balanced pair of `broker_ledger` rows with `remittance_id=0`, and explicitly tells the operator that the transfer does not change cash on hand. The server settlement aggregate currently excludes the zero sentinel as previously documented. The statement detail dialog is read-only; no edit/delete/reversal action for these transfer rows was found in the inspected BrokersScreen. Therefore, an erroneous transfer currently has no in-screen correction workflow; any future correction must be a separately audited compensating transfer or a carefully designed reversal workflow, not a blind deletion of one leg.
- These are source-level confirmations only. No app code, SQL migration, production schema, RLS, auth, financial data, or APK was changed. The Supabase CLI migration-creation blocker remains; no manual migration was substituted for the required CLI workflow.

### Exchange rate and trade lifecycle audit (2026-12-22)

- Read-only review of `ExchangeScreen` and sync merge path:
  - Manager-only rate writes are performed transactionally: upsert `exchange_rates` and append `rate_history` in the same SQLite transaction. Employees have read-only rate controls; they cannot create/edit/delete rates from this screen.
  - Rate and rate-history tables are included in manager upload and in the common inbox merge order. Employee outbox allow-list intentionally does not include these manager-owned rate tables.
  - Currency removal is blocked locally when the currency appears in either side of any exchange trade or has rate-history rows. This protects local historical references.
  - Exchange trades are edited transactionally. The parent trade is updated, old broker exchange legs are removed, and replacement legs are inserted together; customer-linked trades use the parent trade's two currency legs in customer balance calculation. No user-facing hard-delete action for exchange trades was found in the inspected screen; details expose view/edit only.
- No new confirmed defect was established in this narrow source review. Important remaining validation: verify manager rate changes reach employee devices through the actual inbox/RLS path; verify employee offline trade upload and manager merge preserve both currency legs and canonical customer/broker relations; verify editing a broker trade into a customer-linked trade (and vice versa) does not leave stale broker legs after outbox sync. These require runtime multi-device tests and cannot be inferred from source alone.
- No code or database changes were made; no production data/schema/RLS/auth touched; no APK built.

### Daily cash opening/closing lifecycle audit (2026-12-22)

- Read-only source review of the daily cash screen:
  - Opening balances are stored server-side in `daily_cash_openings`, scoped by center/broker and currency; the UI rejects a second opening for the same scope/currency.
  - Daily close reads the latest earlier close for the same scope/currency. A new day's displayed opening carries forward the previous *counted* closing; the first day uses the registered opening balance.
  - Saving a close recomputes the server-authoritative current book balance (`get_center_cash_balance` or `get_broker_physical_cash_balances`) and applies the prior system-vs-counted difference using `calculateDailySystemClosing`. It then upserts the close row for the date/scope/currency.
  - Broker daily close uses the same physical-cash RPC as the broker cash balance screen, not merely the local ledger sum. This avoids treating local ledger-only movements as the authoritative closing balance.
  - The screen also displays a separate daily movement figure calculated from local SQLite rows. That figure is informational and may differ from server-authoritative movement when remote/offline changes have not synchronized; it must not be mistaken for the closing balance.
- Existing unresolved fee-attribution concern remains relevant to daily close: center cash RPC currently counts every paid remittance fee, while broker physical cash RPC does not attribute customer-originated outgoing fees to a broker. This may make center/broker cash ownership inconsistent; intended fee recipient still needs confirmation before changing SQL.
- Runtime scenarios still required: first-day opening, next-day carry-forward after both positive and negative count differences, editing an existing close, two currencies on same date, manager center close, broker close, and employee close after offline activity sync. No live data or production schema was accessed.
- No code changes, no database changes, no APK build. This audit is source-based, not an end-to-end validation.

### Financial report scope and export audit (2026-12-22)

- Read-only review of `ReportsScreen` date validation, employee scoping, calculations, and export:
  - Date range rejects malformed dates and start-after-end; quick filters cover today, current month, and all dates.
  - Activity report unions payments, exchange trades, non-cancelled remittances, and expenses. Separate summaries calculate fees/expenses, broker remittance-fee ledger credits, employee fee/expense totals, and weighted FX profit.
  - Employee filters are applied separately to each source. Exchange trades are included through owned customers, assigned broker exchange legs, or center trades when manager data is enabled. Remittances include creator, assigned broker, forwarded broker, and eligible center-originated rows. Expenses are scoped by owner.
  - Weighted FX profit uses all qualifying trades through the report end date (not just the visible interval) so opening inventory/cost basis can carry into the selected interval; this is intentional for weighted inventory accounting.
- Export gap confirmed: on-screen activity rows carry a `details` field (counter-currency amount/rate/note for trades; party/tracking/status/fee for remittances; account/note for payments), but the PDF/XLSX export mapping writes only date, category, currency, and amount. Therefore exported reports lose material transaction context available on screen. This is a presentation/export completeness issue, not evidence of incorrect ledger balances.
- The screen also exposes broker-fee and employee-net summaries separately; the activity export does not include these summary sections or the FX-profit summary. Confirm desired report/export parity before implementing changes.
- No source code or database changes made. No production access, no APK build. CI not applicable to this read-only audit.

### Forwarded remittance edit consistency gap (2026-12-22)

- Follow-up source trace found a concrete issue beyond row-preservation:
  - Manager can edit a forwarded remittance while it is still PENDING (the edit guard checks status, not whether `forwarded_broker_id` is set).
  - The edit path updates the remittance principal amount/currency and then deletes only base broker-ledger rows, deliberately preserving forwarded broker principal and forwarded broker fee rows.
  - Those preserved forwarded rows are not recalculated/replaced in the edit path. The forwarded principal ledger row can therefore retain the old amount/currency after the underlying remittance amount or currency is edited. The forwarded fee row can likewise remain unchanged if its independently configured forwarding commission is intended to change, although current edit UI does not expose that forwarding commission as a separate field.
- This means the earlier preservation fix prevents accidental deletion/double-credit, but does not guarantee amount consistency when editing the underlying forwarded remittance.
- Safe correction needs explicit product semantics: either disallow editing principal/currency of an already-forwarded pending remittance (require unforward, edit, re-forward), or update the forwarded principal ledger row atomically and define what happens to the separately negotiated forwarded commission. Do not silently overwrite forwarded commission from `broker_fee`; they are distinct fields/workflows.
- No code or database changes made. Branch-only audit note; requires focused regression test before implementation.

### Remittance terminal transition: server/local atomicity audit (2026-12-22)

- Traced `changeStatus` from authoritative server status check through terminal update and local bookkeeping.
- Verified order: client updates the remote `financial_records.payload.status` first; only after server success does it enter a local SQLite transaction to update remittance status and create/delete customer/broker ledger rows. It then removes the remittance outbox item and advances the sync link timestamp.
- Failure window: if the remote status update succeeds but the subsequent local SQLite transaction fails (process interruption, storage error, constraint failure), the server is already terminal while local ledger side effects may not have been applied. The catch path reloads the list, but source inspection does not establish that the missing ledger postings are reconstructed idempotently from the remote terminal record.
- Impact can include missing incoming payout broker-ledger debit, missing outgoing broker commission credit, or missing customer-ledger postings after PAID; cancellation may similarly leave stale pending ledger rows if the local cleanup transaction fails.
- This is a distributed transaction boundary, not a proven routine failure. It needs an explicit recovery/reconciliation mechanism: after pulling a terminal remittance, verify required ledger rows by remittance ID + semantic role and idempotently repair missing rows; ensure cancellation removes only remittance-origin rows and preserves unrelated forwarded obligations according to defined rules. Add fault-injection tests for local transaction failure after remote success, app restart, and subsequent sync.
- Do not move the server transition after local writes without retaining server-side concurrency protection; the current server-first ordering correctly protects concurrent pay/cancel attempts.
- No code or database changes made; no production data accessed or changed; no APK built.

### Confirmed terminal-remittance pull does not repair missing ledger postings (2026-12-22)

- Followed the cloud pull/merge path after the server-first terminal transition audit.
- For a linked remittance, a remote PAID/CANCELLED payload is treated as authoritative even when a local outbox item exists; the stale outbox item is deleted and the remittance row is updated from the remote payload.
- The merge path then writes the cloud sync link and acknowledges delivery. It does not call the local PAID/CANCELLED bookkeeping used by `changeStatus`, nor does it verify/recreate the required `customer_ledger` or `broker_ledger` postings.
- Therefore the previously identified failure window is not automatically repaired by the next sync pull. If the server terminal transition succeeded but local posting transaction failed, a later pull can update local remittance status to terminal while leaving ledger postings absent (or stale). This is now a source-confirmed recovery gap.
- Do not blindly replay the whole status handler on pull: it also performs server transitions and cleanup and could duplicate or erase forwarded obligations. Implement a separate idempotent reconciliation routine with explicit semantic row identities for each posting type, and tests for outgoing/incoming × paid/cancelled × customer/broker/forwarded cases, including partially-present ledgers.
- No code, schema, or production data changes made. This is a source-level finding; no runtime fault-injection harness was available.

### Terminal remittance reconciliation scope: PAID and CANCELLED (2026-12-22)

- Compared the local `changeStatus` transaction with the remote inbox merge behavior:
  - Local PAID transition conditionally creates outgoing broker commission and incoming broker payout rows, relying on the pending customer/source rows already created with the remittance.
  - Local CANCELLED transition removes customer and broker rows tied to the remittance.
  - If a previously cancelled local remittance is restored to PENDING through a legitimate authoritative correction, the local handler has a branch to recreate base customer/broker rows; ordinary server transition currently does not allow terminal-to-pending.
- Remote inbox merge only maps the remittance payload into the `remittances` table, writes the cloud link, and clears outbox. It does not run either the PAID postings or CANCELLED cleanup.
- Thus recovery must reconcile both directions, not merely insert missing PAID rows:
  - PAID: ensure the required commission/payout posting exists without duplicating a posting that is already present; preserve the pending base customer/source entries.
  - CANCELLED: remove only rows belonging to the cancelled remittance, including forwarded pending principal/fee obligations, without touching unrelated broker entries.
- A generic `INSERT OR IGNORE` is insufficient: current broker/customer ledger tables do not have a semantic unique key for each posting role, and descriptions/amount/currency alone are not a safe global identity. The reconciler needs explicit role predicates and a carefully defined repair policy for duplicate/partial legacy rows.
- The forwarding workflow itself updates `forwarded_broker_id` and its two broker-ledger rows atomically in local SQLite; the canonical forwarded broker UUID is then required during cloud upload. The manager payer-name override remains device-local by design and is not a cloud accounting field.
- No source or database changes made. This is a design constraint for the reconciliation implementation; no live data accessed.

### Remittance ledger reconciliation must validate existing rows, not only existence (2026-12-22)

- Confirmed local `customer_ledger` and `broker_ledger` schemas have auto-increment row IDs but no semantic unique constraint for a remittance posting role. Their remittance indexes are non-unique (broker index is on broker/currency only).
- Current PAID handling checks only whether a broker commission row exists for the remittance with exact description `کارمزد صراف حواله ارسالی`, or whether an incoming payout row exists with a broad description prefix `پرداخت حواله دریافتی به گیرنده%`. It does not validate the existing row's broker ID, amount, currency, or date before deciding no insert is needed.
- Therefore an existing but incorrect/mis-attributed posting can suppress repair just as a missing posting can. A future reconciler must compare the full expected semantic tuple (remittance ID, posting role, broker/customer identity, currency, signed amount, and applicable date) and explicitly decide how to handle duplicate rows.
- Do not add a global unique index on `remittance_id`: multiple legitimate postings per remittance already exist (customer principal and fee; forwarded broker principal and fee; base broker remittance and settlement/commission rows). Any uniqueness mechanism must encode posting role and remain compatible with legacy data.
- CANCELLED currently deletes all customer and broker ledger rows for that remittance ID, which intentionally removes forwarded principal/fee as well as base rows. Reconciliation must preserve this scope and must not delete unrelated rows with other remittance IDs.
- No code/schema changes made. Source inspection only; no live data accessed.


### Post-merge reconciliation placement audit (2026-12-22)

- Inspected the complete local cloud-inbox merge ordering in `app-rn/App.tsx`: parent `remittances` are merged before `customer_ledger` and `broker_ledger`; the order continues through the other ledger tables before merge completion.
- For terminal remittances, the merge code updates/recreates the linked `remittances` row from the authoritative payload, but does not invoke `changeStatus` bookkeeping or a remittance-ledger repair helper. The unchanged-row fast path also skips remittance bookkeeping after delivery acknowledgement.
- This establishes the safe insertion point for a future repair pass: **after all inbox tables and tombstones have been merged**, not immediately after the remittance parent row. Running earlier could create a derived posting before its independently synced ledger row arrives, causing duplicates when that ledger row is merged later.
- Reconciliation must remain a local-only operation and must not re-run the server status RPC. It should compare each expected semantic posting tuple against all local rows, including broker/customer identity, currency, signed amount, and date; it must handle exact duplicates and conflicting legacy rows explicitly rather than assuming that one matching description means the posting is correct.
- The code currently exposes no verified runtime/fault-injection test harness for this cross-table sync lifecycle. No repair code was added because row-role identity, conflict resolution for already-present incorrect rows, and employee-vs-manager write authority need focused tests before changing financial behavior.
- No schema or production changes, no live data access, and no APK build.


### Terminal posting semantics cross-check against local status handler (2026-12-22)

- Re-read the full `changeStatus` transaction and the remittance-create ledger writer to distinguish base postings from terminal-only postings.
- Base postings are created when a remittance is first saved (while PENDING): outgoing customer principal/fee debits when a sender customer is linked, incoming recipient-customer credit when a receiver customer is linked, and outgoing broker principal debit when `broker_id > 0`.
- The PENDING -> PAID transition does **not** create customer principal/fee rows. It adds only (a) outgoing broker commission credit when `broker_fee > 0`, using `forwarded_broker_id || broker_id`, and (b) incoming broker payout debit, using `forwarded_broker_id || broker_id` and payment currency/amount.
- PENDING -> CANCELLED deletes all `customer_ledger` and `broker_ledger` rows with that remittance ID. The local handler also contains a CANCELLED -> PENDING restoration branch that recreates base postings, although ordinary server transition policy is terminal.
- Consequence for repair design: a PAID reconciliation pass must validate both the base PENDING-origin postings and the PAID-only broker settlement/commission postings. A CANCELLED pass should enforce absence of all remittance-scoped customer/broker postings. It must not manufacture customer rows merely because status is PAID; customer rows are based on linked party and remittance creation semantics.
- Existing PAID guards check commission/settlement descriptions for existence only; they do not validate broker ID, currency, signed amount, or date. The settlement check uses a broad description prefix. These are not safe semantic identities for repair.
- No code changes. Source-only audit; no live database, production server, or APK touched.


### Remittance creation atomicity check (2026-12-22)

- Confirmed the create/edit save path wraps the remittance parent write and its initial customer/broker ledger postings in the same `db.withTransactionAsync` block.
- For a newly created outgoing remittance, that transaction writes the sender-customer principal debit and optional fee debit (when linked), plus the broker principal debit (when a broker is linked). For incoming, it writes the recipient-customer payout credit when linked.
- Therefore, under SQLite transaction semantics, a failure during initial creation should roll back the parent and these base postings together. The separate server-first terminal-status transaction does not include those already-committed base postings.
- This narrows the previously documented terminal-transition failure: when remote PAID succeeds but the local terminal transaction fails, the most direct missing side effects are the PAID-only outgoing broker commission credit or incoming broker payout debit, while the pre-existing base postings should remain. This is a likely failure mode, not a reproduced runtime incident.
- Reconciliation still needs a separate path for independently observed legacy/inconsistent rows; do not conflate that broader repair with terminal transition recovery.
- No code changes, tests, schema changes, live data access, deployment, or APK build.


### Read-only PAID remittance terminal audit integrated after cloud merge (2026-12-22)

- Added a post-merge audit after all inbox tables and tombstones are processed. It reads PAID remittances and their remittance-scoped broker-ledger rows, then checks the PAID-only outgoing commission and incoming payout postings using broker identity, currency, signed amount, description role, and date.
- The audit reports possible missing, mismatched, and duplicate terminal postings in the sync completion message. It does not insert, update, or delete any financial row.
- The audit runs only after the full merge pass, so broker-ledger rows are not checked before their parent remittance/broker merge ordering has completed. Rows still blocked in the inbox can nevertheless produce a possible-missing warning; this is intentionally a warning, not an automatic repair.
- Improved the pure audit helper to report an unexpected extra conflicting row even when one exact row also exists.
- Added tests for conflicting-plus-exact rows and static verification that audit invocation follows tombstone processing.
- Commits: `3c70047` (post-merge integration), `d04da92` (mixed conflict reporting), `d3ccfc4` (ordering/conflict tests).
- CI workflow runs were queried for the test commit and none were returned. Tests are written but not verified as executed.
- No financial ledger rows are modified by this feature. No production schema/RLS/auth/Edge Functions/data changes, deployment, or APK build.


### Broker-to-broker transfer balance fix (2026-12-22)

- Fixed the local SQLite representation of standalone broker transfers. Transfer legs now use `remittance_id = NULL` rather than numeric zero.
- Added a safe local table rebuild for older installs where `broker_ledger.remittance_id` was declared NOT NULL. Existing rows are copied with IDs and all financial fields preserved; zero sentinel values become NULL; the broker-ledger index is recreated.
- Legacy transfer rows converted from zero are explicitly re-queued for cloud upload so the server-side financial-record payload is updated too.
- This aligns with the existing broker balance RPC's inclusion rule for generic broker-ledger entries (NULL/empty remittance reference or a matching PAID remittance), and addresses the previously excluded transfer legs.
- Added a static regression test for the nullable schema, zero-to-NULL migration, new transfer inserts, and outbox requeue.
- Commit: `d7e4ebc` implementation; `bc3d18d` regression test.
- GitHub React Native checks workflow was observed pending for `bc3d18d`; no pass/fail result yet.

### Remaining server-side physical cash sign correction

- Re-inspected `20261218130000_broker_physical_cash_balance.sql`. Its cash-payment branch currently adds `RECEIVE` and subtracts `PAY`, while the app's broker ledger writer records `RECEIVE` as negative and `PAY` as positive. The physical-cash RPC sign is therefore reversed for broker cash payments.
- This requires a new Supabase migration to replace the RPC, followed by a test query against a non-production database. The Supabase CLI is not installed in this environment (`supabase: command not found`), and repository constraints prohibit hand-authoring a migration file or changing production. No migration or server change was made.
- This item remains open until the Supabase CLI migration workflow is available and the correction can be tested on a non-production branch/database.


- CI follow-up: the React Native checks run for `bc3d18d` was later cancelled (not passed); no test execution result is available. The subsequent documentation-only commit did not return a workflow run.


### Offline-first implementation audit (2026-12-22)

- Confirmed local SQLite tables and CRUD foundations already exist for exchange rates/history, exchange trades, brokers/customers, remittances, payments, expenses, and the associated ledgers. Local full-database/photo backup and restore are also implemented.
- Confirmed the app is not yet truly server-free on a fresh install: `AuthGate` requires a cached authenticated user/profile/device approval for offline access; without a prior online sign-in and approved-device cache, startup cannot enter the app. A separate local-only owner mode is needed and must not impersonate an authenticated employee or be allowed to sync accidentally.
- Confirmed `BalanceScreen` uses server RPCs for authoritative center/broker physical cash. Its offline center fallback is only a local movement estimate and explicitly omits server opening balances/other-device activity. Employee personal physical cash currently remains unavailable offline. Daily opening/closing records are remote-only in the inspected code; do not represent a local ledger estimate as a counted cash close.
- Confirmed local audit-log fallback exists, while cloud inbox and central activity feed are remote review features. These should be clearly unavailable in standalone local mode.
- Added `dakhlak-port/OFFLINE_FIRST_PLAN.md` (commit `69d9335`) and `dakhlak-port/OFFLINE_READINESS_AUDIT.md` (commit `216a138`) to record the user's offline-first decision, acceptance criteria, confirmed dependencies, and safe/deferred workflows.
- Next implementation gate: inspect the complete `AuthGate`/app root and database initialization before introducing a standalone local-owner profile. Add an explicit local-only mode isolated from Supabase sync, then verify first launch with no network. This is a security boundary: local owner mode must never be treated as a server-approved employee/admin identity.
- No application source changes, server/database changes, APK build, or device tests were made in this audit. No Supabase branch or cost was incurred.


## Local shell and cash-close safety follow-up

- `AppShell` independently resolves the current user/profile from Supabase or cached SecureStore values; it does not consume the AuthGate's in-memory profile. Added an explicit local-only identity path there so the standalone owner is consistently recognized as the local manager in the main navigation and local CRUD screens.
- Removed server-only destinations from local-only navigation: cloud inbox, support tickets, employee management, and device management are not offered in standalone mode. Local backup, PIN, appearance, local activity, reports, reminders, and exchange workflows remain accessible.
- Daily cash opening/closing still has no verified local schema or reconciliation semantics. In local-only mode, its save controls are now disabled and a warning explains that no local cash opening/closing ledger exists yet; the screen must not imply that zero or a movement estimate is an actual counted close.
- Commit `2ee0390` adds AppShell local owner identity and hides remote-only destinations. Commit `4c63dde` disables server-only cash opening/closing controls in local mode.
- No claim of passing tests or device validation. No server, production data, Supabase branch, or APK changes.


## Device-local cash count ledger — first safe slice

- Added SQLite table `local_cash_counts`, isolated from cloud sync, with unique keys for scope, broker, currency, date, and record type (`OPENING`/`CLOSING`).
- Local-only mode can now save one opening count per selected scope/currency and save or revise the counted closing for a date. Records are read back from SQLite and recent local closing history is shown after reload.
- This first slice deliberately stores counted physical amounts only. It does **not** invent a system cash balance or a variance: local history returns `NULL` for system closing and difference, and the UI labels these as not calculated. The existing transaction-derived cash estimate is not presented as an audited physical count.
- The local count table is not added to sync/outbox allow-lists and will not upload in a future server connection by accident. A later server phase needs an explicit reviewed migration and mapping if the user chooses to synchronize these records.
- Source commit `5bd2fb6`; regression assertions added in `4cd7639`. GitHub Actions run `50885979221` was queued at the time of this note; no pass is claimed yet.
- Remaining before a complete cashbook: explicit local cash movement register, tested attribution of each exchange/remittance/payment/expense to center or broker physical cash, system balance calculation, counted-vs-system variance, date rollover rules, and device-level testing. Until then, local opening/closing records are a counted-cash log only, not full reconciliation.


### CI follow-up for local cash count ledger

- CI run `50886414405`: TypeScript passed after adding explicit non-null Supabase guards on the server-only branches of opening/closing handlers. Accounting tests then exposed one obsolete assertion that still expected local opening/closing to be disabled; the new local cash count functionality had intentionally enabled them.
- Updated that regression test in commit `58210f9` to assert local persistence and the explicit no-fabricated-balance warning. Added backup/restore coverage assertion in `83a60c3` (generic SQLite-table backup/restore includes `local_cash_counts`).
- Latest run for `58210f9`: `50886588866`; queued/running at the time of this update. No final pass claimed yet.


### Local physical-cash movement slice: center exchange trades

- Added `local_cash_movements` to SQLite. In local-only mode, saving a center exchange trade writes two signed cash legs: BUY adds the foreign currency and subtracts the counter currency; SELL subtracts the foreign currency and adds the counter currency.
- Editing a trade deletes and recreates its linked movement rows in the same SQLite transaction. Broker-linked trades are deliberately excluded from center physical cash; their broker ledger is not proof that cash physically changed hands at the center.
- These rows are local-only and excluded from cloud upload. The generic SQLite backup/restore includes this table.
- Regression assertions added in commit `8409567`; source implementation commit `5a561c6`.
- This is not yet a full cashbook. Remittance status/settlement, customer/broker payments, expenses, broker physical cash, cash transfers, and cash-in-hand movements still need explicit, reviewed cash-vs-credit attribution. Do not calculate a full system closing balance or variance from the current partial movement set.
- CI run `50886588866` was cancelled during dependency installation; its job was successfully re-run, but no final result has yet been observed for the latest source/test commits. No pass is claimed.


- CI follow-up: run `50887068540` completed with TypeScript passing and 31/32 accounting tests passing. The only failure was a brittle static assertion that did not account for escaped SQL quotes; implementation was unchanged and the assertion was made robust in commit `fe45f90`. New CI run `50887548284` is in progress; do not mark the cash-movement slice verified until it passes.


- Offline center cash estimate tightened after payment-method attribution: it now sums only `local_cash_movements` explicitly recorded for the center. It no longer infers physical cash from every payment, expense, or remittance row. Until remittance settlement and opening balances are classified/available locally, this remains a partial movement estimate, not a complete cash balance.

- Payment and expense history now displays the locally stored settlement attribution (`نقدی` / `حسابی` / `نامشخص`); legacy rows without a choice remain visibly unspecified. Broker-to-broker account transfers use a NULL remittance reference and remain account-only; they do not create physical-cash movements.

- Local-only remittance records can be created, reviewed, and moved from `PENDING` to `PAID` or `CANCELLED` entirely offline. The transition, related broker-ledger postings, and local audit-log entry are committed in one SQLite transaction; terminal states cannot be changed again. A local `PAID` state is an accounting/status record only: it deliberately creates **no physical-cash movement** because cash-versus-account settlement has not been established. The server-backed mode still checks authoritative server state and concurrency before terminal transitions.

- Refinement: the offline center cash estimate uses the latest locally recorded opening count per currency, then adds only explicitly classified center cash movements dated on/after that opening. Server-only opening balances and unclassified remittance settlements remain excluded; this is still not a fully reconciled cash balance.


### Latest local opening baseline correction (2026-12-22)

- Offline center-cash estimate now uses the **latest** local opening count per currency as its baseline, then adds only center-scoped, explicitly classified cash movements dated on/after that opening. This prevents a stale earliest opening from being carried forward after a newer daily count.
- This remains a partial estimate, not authoritative cash or full reconciliation; remittance settlement and other cash sources are still excluded until their physical-cash semantics are verified.
- Regression assertion added for descending opening-date selection. Source/test commits: `59c3ce1`, `f9ff5a8`; check CI before claiming validation.


### آفلاین‌سازی ثبت نهایی حواله (2026-12-22)

- در حالت محلی مستقل، حوالهٔ در انتظار اکنون می‌تواند به‌صورت آفلاین «پرداخت‌شده» یا «لغوشده» ثبت شود؛ وضعیت و ثبت‌های حسابداری مرتبط در یک تراکنش SQLite ذخیره می‌شوند.
- ثبت پرداخت حوالهٔ خروجی، کارمزد صراف را در دفتر صراف ثبت می‌کند؛ ثبت پرداخت حوالهٔ ورودی، بدهی/پرداخت به گیرنده را در دفتر صراف مطابق منطق موجود ثبت می‌کند. تکرار ثبت با کنترل رکورد موجود جلوگیری می‌شود.
- این تغییر **هیچ گردش نقدی صندوق ایجاد نمی‌کند** و پیام تأیید روشن می‌گوید پرداخت‌شده‌بودن حواله به‌تنهایی اثبات پرداخت نقدی نیست. رسید تصویری در حالت محلی در حافظهٔ دستگاه ذخیره می‌شود.
- لغو محلی گردش‌های وابسته به حواله را حذف می‌کند. در حالت سرور، مسیر قبلیِ تأیید سرور و کنترل رقابت دست‌نخورده باقی مانده است.
- تست رگرسیون برای مسیر محلی، تراکنش، ثبت دفتر و عدم ایجاد گردش نقدی اضافه شد. اجرای CI این تغییر باید جداگانه تأیید شود.

- هر تغییر نهایی آفلاین حواله اکنون در `audit_logs` محلی نیز ثبت می‌شود (پرداخت آفلاین/لغو آفلاین، شماره حواله و توضیح عدم فرض گردش نقدی) تا ردپای تغییر روی دستگاه باقی بماند.


### Validation and parity note — 2026-12-22

- Confirmed on branch `dakhlak-conversion`: GitHub Actions run `50890612695` for commit `67606bf62b` completed successfully; TypeScript check and accounting tests both passed. This is source/CI validation only, not a physical-device, airplane-mode, multi-device, or full Dakhlak parity sign-off.
- Offline remittance terminal transitions are local-only and audited, but their `PAID` status is not proof of cash settlement. No remittance principal/payout movement is included in the offline center-cash estimate until cash-versus-account and payer ownership are explicitly established.
- Offline cash counts retain counted opening/closing values; system closing and variance remain uncalculated. The center estimate is partial and must not be described as reconciled cash.


- Offline broker settlement balance: when Supabase is unavailable, the broker list now retains balances calculated from the local broker, exchange, and payment ledgers instead of clearing them as a server error. These are local settlement-ledger totals only; they are not broker physical-cash balances and cannot include remote/other-device activity. Employee broker cash remains server-authoritative.


## Offline exchange-only report scope

In local-only mode, the financial report skips the deferred retail/product-sales query and hides the product-sales section. Exchange-trade profit/loss, remittance fees, expenses, broker fees, and exchange-house financial movements remain available. Server-connected mode retains the existing product report. Regression coverage is in `app-rn/tests/accounting.test.cjs`; validation is pending CI.


- Customer-to-customer transfer review: the local transfer action writes equal-and-opposite entries to `customer_manual_ledger` inside one SQLite transaction. It does not create a payment row or physical-cash movement. A regression test now guards atomicity, both signs, and separation from cash. Validation is pending CI.

- Customer and broker balance transfer regression coverage: the shared balance-screen transfer handler writes equal-and-opposite entries to the appropriate party ledger in one SQLite transaction, with no payment row or physical-cash movement. This supplements the customer-screen transfer test. CI validation is pending.


### Account-transfer access and role validation (2026-12-22)

- Confirmed the customer/broker account-transfer actions are reachable from their respective screens, and the Balance screen exposes a manager-only entry point. The transfer handlers independently reject employee invocation; transfers remain equal-and-opposite account-ledger entries and do not create cash movements.
- GitHub Actions run `50995835294` for commit `57960f26ab239c39f064cf91a8538959c4835fb0` completed successfully: TypeScript check and accounting tests passed. This is CI validation, not device testing or full feature-parity sign-off.


### Exchange trade ledger sign and cash-scope validation (2026-12-22)

- Corrected the local center-cash attribution rule: only an exchange trade with neither a customer nor a broker linked creates center cash movements. Customer-linked trades affect the customer account ledger but do not, by themselves, prove a physical cash handoff; broker-linked trades remain in the broker exchange ledger.
- Regression coverage checks BUY/SELL signs for customer foreign/counter legs, broker foreign/counter legs, center cash foreign/counter legs, and verifies that editing a trade removes stale postings before rebuilding entries for its current scope.
- GitHub Actions run `50996828047` for commit `105248607228119437f1bde96ee1c1427228256d` completed successfully: TypeScript check and accounting tests passed. This is CI validation only; it is not physical-device/airplane-mode validation or full Dakhlak parity sign-off.


### Exchange trade deletion gap (2026-12-22)

- Reviewed the exchange-trade detail and save/edit flows. The current React Native screen exposes detail viewing and manager edit, but no exchange-trade delete action or `DELETE FROM exchange_transactions` path is present in `App.tsx`.
- Therefore deletion and dependent-ledger cleanup are not implemented/verified. Do not delete trade rows through ad-hoc SQL: a safe future implementation must atomically remove/reverse customer account effects, broker exchange ledger rows, and local center cash movements, with role checks and audit history. This is an explicit remaining parity gap, not a completed feature.
- The account-link restoration regression test in commit `c898b85` passed GitHub Actions run `50997534883` (TypeScript and accounting tests). No device validation is implied.

- حذف معاملهٔ ارز در حالت محلی: دکمهٔ حذف فقط برای مدیر و فقط در local-only نمایش داده می‌شود؛ با تأیید کاربر، رکورد معامله، ثبت‌های broker_exchange_ledger و local_cash_movements در یک تراکنش SQLite حذف می‌شوند و snapshot معامله در audit_logs باقی می‌ماند. مسیر سروری حذف ندارد. آزمون CI برای این تغییر در انتظار اجرا/نتیجه است.


### Broker physical-cash RPC sign issue — deferred server phase (2026-12-22)

- Read-only comparison of `supabase/migrations/20261218130000_broker_physical_cash_balance.sql` with the app's broker-payment ledger posting shows a direction mismatch in the RPC's payment branch. The app records `RECEIVE` as a negative broker-ledger amount (cash received from the broker reduces cash held by that broker) and `PAY` as positive (cash paid to the broker increases cash held by that broker). The RPC currently calculates `RECEIVE` as `+amount` and `PAY` as `-amount`, reversing both physical-cash directions.
- This affects the server-authoritative broker physical-cash display/daily-close calculation; it is distinct from the local settlement-ledger balance and must not be “fixed” by changing local broker statement signs.
- Deferred deliberately: no Supabase branch, CLI migration, production schema, RPC, or server data was changed. In the later approved server phase, verify original Dakhlak semantics and add a new migration that corrects the RPC, then test both payment directions and customer-linked payments before deployment.


### Offline remittance concurrency guard — CI verified (2026-12-22)

- The earlier exchange-trade deletion gap above is superseded by the local-only manager delete implementation documented immediately below it; GitHub Actions run `50999231653` passed TypeScript and accounting tests for that implementation.
- Offline remittance terminal transitions now re-read the current row inside the SQLite transaction, require `status='PENDING'` in the conditional UPDATE, and abort unless exactly one row changes. Audit and broker-ledger posting occur only after this guard succeeds, preventing a stale/double action from producing duplicate local terminal postings.
- Regression test added in commit `dff90237a60d491e7512793946c1ad32fc2771c4`. GitHub Actions run `51001228714` completed successfully: TypeScript check and accounting tests passed. This is automated validation only; no physical-device or airplane-mode validation is implied.


### Offline payment and expense duplicate-submit guards — CI verified (2026-12-22)

- Payment and expense save handlers now acquire synchronous `useRef` locks before the first asynchronous SQLite operation, preventing rapid repeated taps from starting duplicate saves. Locks are released in `finally`.
- When editing, each handler requires the targeted UPDATE to affect exactly one row before replacing related broker-ledger or local cash-attribution/movement rows. A missing or unauthorized stale edit therefore aborts before dependent postings are changed.
- Regression tests cover payment and expense rapid-submit locks and stale-edit guards. GitHub Actions run `51001885617` for commit `232268454282d1cca4ace1e49ff2daeafddd0917` completed successfully: TypeScript check and all accounting tests passed. This is automated CI validation only; no physical-device or airplane-mode validation is implied.


### Customer, broker and remittance save integrity — CI verified (2026-12-22)

- Customer and broker deletion now checks all linked financial/remittance references and deletes only when unreferenced, with the reference check and DELETE in one SQLite transaction. Broker deletion also checks expenses linked through `canonical_broker_links`. Both flows use synchronous delete locks, verify exactly one deleted row, and retain an audit snapshot. Employee deletion is blocked.
- Remittance creation/edit now takes a synchronous in-flight lock before its first asynchronous operation. Edit eligibility is checked after lock acquisition and rechecked inside the SQLite transaction; the lock is released in `finally`.
- Regression tests cover customer/broker deletion guards and remittance duplicate-save/stale-edit protection. GitHub Actions run `51003836203` for commit `261d6754c1658300b837cb02c3b218e43bdd4864` passed TypeScript and all 62 accounting tests. CI is not device or airplane-mode validation.


### Account-transfer and exchange-mutation concurrency — CI verified (2026-12-22)

- Customer-to-customer, broker-to-broker, and BalanceScreen account transfers now use synchronous locks to prevent duplicate submissions from rapid taps. Each path retains its existing atomic equal-and-opposite ledger writes and does not create physical cash movements.
- Exchange rate save, trade save/edit, and local-only trade deletion share one synchronous mutation lock. Editing a trade now requires the UPDATE to affect exactly one row before deleting/rebuilding its broker ledger legs. The lock is released in `finally`.
- Regression tests cover all three transfer forms and exchange rate/trade save/delete concurrency. GitHub Actions run `51004751108` for commit `9e75f14ddefdcf97523a4d213b86ba9045b40885` passed TypeScript and all 65 accounting tests. This is CI validation only; no physical-device or airplane-mode validation is implied.


### Customer ledger and remittance action concurrency — CI verified (2026-12-22)

- Manual customer-ledger adjustments now acquire a synchronous lock before the SQLite insert, preventing rapid duplicate debt/credit entries.
- Remittance status changes are serialized per remittance ID in both local-only and server-backed modes; the existing local conditional `PENDING` update and server-side authoritative transition checks remain intact. Forwarding a remittance also uses a synchronous lock to prevent repeated rapid forwarding.
- Regression tests cover manual customer-ledger adjustments, per-record status changes, and remittance forwarding. GitHub Actions run `51005527955` for commit `45757999bee6aa49173df3a32de446fe51771fcf` passed TypeScript and all 67 accounting tests. This remains CI-only validation, not device or airplane-mode verification.


### Customer/broker profile stale-edit guard — CI verified (2026-12-22)

- Customer and broker profile edits now capture the SQLite UPDATE result and abort unless exactly one row was changed. A deleted or unauthorized stale record can no longer be reflected as a successful profile edit in the screen state.
- Regression coverage added for both edit paths. GitHub Actions run `51005903153` for commit `c89b407b9838367cce49e1fa864164dc66150813` passed TypeScript and all 68 accounting tests. This is automated CI validation only.


### Customer/broker profile stale-edit protection — CI verified (2026-12-22)

- Profile edit handlers now check the SQLite UPDATE result and require exactly one affected row before updating the selected profile in UI state. A deleted or unauthorized stale customer/broker record is reported as an error rather than shown as successfully edited.
- Regression test covers both customer and broker edit paths. GitHub Actions run `51005903153` for commit `c89b407b9838367cce49e1fa864164dc66150813` passed TypeScript and all 68 accounting tests.


### Exchange reports — export coverage extended (2026-12-22)

- The exchange profit/loss report now exports one row per currency pair, with matched sale quantity, unmatched sale quantity, result amount and result currency. This prevents mixing results across pairs and discloses sales not covered by recorded purchase cost. GitHub Actions run `51007168556` passed TypeScript and accounting tests for this export.
- The exchange screen's pair-wise turnover summary now also has an export with transaction count and buy/sell volumes in both currencies, kept separate for each pair. Regression test added; CI run for this second export is pending at the time of this note.
- These are exports of the currently loaded/filtered trade dataset, not a full reconciliation or physical-cash report. Full settlement/reconciliation semantics and Dakhlak APK parity remain open; no cash-on-hand claim is made.


### Financial report export extension — CI verified (2026-12-22)

- Added export actions for general expenses by currency, broker fee income by broker/currency, and employee fee income/expenses/net by employee/currency.
- Added regression assertions for each export's columns and source fields.
- GitHub Actions run `51010387207` completed successfully: dependency installation, TypeScript check, and all configured accounting tests passed.
- Together with the separately verified currency-pair turnover export (run `51007425489`) and exchange profit/loss export (run `51007168556`), the current reports now provide downloadable CSV views for these loaded datasets.
- Scope remains limited to records loaded by the existing report queries and filters. These exports do not constitute complete settlement reconciliation, physical cash proof, or full Dakhlak parity.


## Consolidated milestone status — 2026-12-22

### Completed in the current offline-first conversion branch
- Local-only startup defaults to no Supabase client; local SQLite remains the operating store. Existing production auth/sync source is retained but not activated in local-only mode.
- Core exchange rates, rate history, BUY/SELL transactions, customer/broker association, local account statements, account transfers, local remittance status, local cash counts, explicitly classified local cash movements, backup/restore and audit snapshots are implemented as recorded above.
- Exchange profit/loss CSV, currency-pair turnover CSV, general expense CSV, broker-fee CSV, and employee financial summary CSV are implemented.
- Current accounting test file contains 71 regression tests. Relevant report-export CI runs passed: `51007168556`, `51007425489`, and `51010387207`. The latest documentation CI run `51010743612` also passed TypeScript and accounting tests.
- Read-only source scan of `App.tsx`, `supabase.ts`, `.env.example`, and `package.json` found no Dakhlak API host or service-role key reference. The app retains the existing HesabKetab project URL and a public publishable key; local-only mode does not instantiate its client.

### Not signed off / cannot be truthfully marked complete yet
- Physical Android device and airplane-mode cold-start / restart / database-upgrade validation.
- Full APK screen-by-screen and business-rule parity: the supplied APK is compiled Flutter/Dart, not editable source; route strings alone do not define accounting semantics.
- Full double-entry/general journal, if that is what Dakhlak's journal screen represents.
- Authoritative physical cash reconciliation: local counts and explicitly classified movements are available, but cash-vs-account attribution and all remittance/fee payer cases are not fully established.
- Dashboard KPI definitions and reconciliation totals require confirmed Dakhlak formulas; no guessed financial KPI has been added.
- Multi-device sync, server-side RPC discrepancies, remote backup and production integration are outside the approved offline-first phase.

### Release gate
The offline-first source milestone is CI-validated, but it is **not a device-tested or full-parity release**. Keep the APK build, production/server changes, Supabase paid branch, and any data migration deferred until the user explicitly authorizes those separate steps. Continue all code work only on `dakhlak-conversion`.


## Fresh-install startup and latest CI checkpoint — 2026-12-22
- Source-level review of `Root`, `SecurityGate`, and `AuthGate` confirms a first-install local-only path: bundled fonts/local settings load, SQLite initializes, the user creates a local PIN, and AuthGate supplies a synthetic local manager without Supabase session/profile/device calls. Cloud sync is disabled in this mode. Physical airplane-mode cold-start/restart/database-upgrade testing remains a release gate.
- Backup restore now validates the complete embedded-media manifest before validating legacy paths and before writing restored files. This resolves a validation-order defect found during review.
- Latest code head at review: `8e5a7e468c60c7297086d829b7736b625dfbe2eb`; CI run `51015213693` passed dependency installation, TypeScript and accounting tests. Documentation update: `76e4954b44d4aadda31e7c57dd98e162d2b24bc4`.
- CI does not certify physical-device behavior, actual backup compatibility, or full Dakhlak parity. No APK was built and no server/production resources were changed.


### Latest verified change — backup restore validation (2026-12-22)
- Commit `8e5a7e468c60c7297086d829b7736b625dfbe2eb` validates embedded media references before extracting files or replacing SQLite data.
- GitHub Actions run `51015213693` passed. This verifies the automated project checks, not an on-device restore.
- Backup restore still requires testing on a physical Android device, including a backup containing photos and a legacy backup that references files already on the device.


### Backup v3 table-manifest validation — CI verified (2026-12-22)
- New full backups use format version 3 and include a sorted table manifest plus per-table row counts. Restore checks the manifest, table-name set, array shape and row counts before media writes or SQLite replacement.
- Restore continues to accept legacy v1/v2 backups; those older formats do not receive the new v3 manifest/count checks.
- A malformed escaped-newline insertion in the validation block caused the first CI attempt to fail TypeScript. It was corrected; the checked-in source was re-read to confirm ordinary line breaks.
- GitHub Actions run `51036341867` for exact branch head `15f2174f0eb622340f7e378fa6392bd9741c0dc1` completed successfully: dependency installation, TypeScript check and accounting tests all passed.
- This is automated CI validation only. It does not prove cryptographic integrity, actual compatibility with user backup files, or physical-device restore behavior. APK build remains deferred.


### Legacy backup restore notice — 2026-12-22
- Restore continues to accept backup formats v1 and v2 without applying v3-only table-manifest and row-count validation. The restore screen now explains this limitation before selection, and a successful v1/v2 restore repeats the notice in its result message.
- Regression assertions cover both the persistent UI notice and the post-restore warning. Source commit `7438d65a9a4844d6f5ddae51d60f2327643a1cf5`; test commit / current branch head `4fcc7fd122862710b96969ee4bd5b56c285ff20a`.
- GitHub Actions run `51037680684` was cancelled when a newer documentation commit superseded it. The subsequent run `51037765656` on documentation commit `f72bed39cc9048a495fa8dee1da461cd0df874a6` completed successfully; dependency installation, TypeScript check, and accounting tests all passed. The tested tree includes source commit `7438d65a9a4844d6f5ddae51d60f2327643a1cf5` and test commit `4fcc7fd122862710b96969ee4bd5b56c285ff20a`.
- No actual legacy user backup has been restored on a physical device. v1/v2 compatibility remains source-level plus CI coverage, not a device-tested guarantee.


### Legacy backup warning CI result — 2026-12-22
- Superseding GitHub Actions run `51037765656` completed successfully on `f72bed39cc9048a495fa8dee1da461cd0df874a6`, including the legacy restore UI and post-restore notice plus regression assertions. All configured CI steps passed.
- The exact code/test commits are `7438d65a9a4844d6f5ddae51d60f2327643a1cf5` and `4fcc7fd122862710b96969ee4bd5b56c285ff20a`. Documentation-only follow-up is `f72bed39cc9048a495fa8dee1da461cd0df874a6`.
- This confirms automated checks only. No physical device restore or actual user-supplied v1/v2 backup has been tested.


### Legacy backup media compatibility tests — CI verified (2026-12-22)
- Added regression assertions that v1/v2 backups may omit an embedded-media list, and that a legacy media path not included in the archive must be checked on-device before restore proceeds.
- Exact test commit / branch head `60bf0e4eb3a1d535139dad56ac56e364e6c974ff`. GitHub Actions run `51038232432` completed successfully: dependency installation, TypeScript check, and accounting tests all passed.
- This validates source-level guards only; no actual legacy backup or photo set has been restored on a physical Android device.

### Account transfer and standalone journal parity review — 2026-12-22
- Re-inspected all three local account-transfer save handlers: customer-to-customer from the customer screen, broker-to-broker from the broker screen, and the shared Balance screen handler for either account type.
- Each path validates distinct source/destination accounts and a positive amount, acquires a synchronous duplicate-submit lock, and writes equal-and-opposite entries in one SQLite transaction. Customer entries use `customer_manual_ledger`; broker entries use `broker_ledger` with a NULL remittance reference. These account transfers do not create payment rows or `local_cash_movements`; they are settlement-ledger transfers, not proof of physical cash movement.
- Added focused regression assertions for atomicity, both signs, and cash/payment separation on the customer-screen and broker-screen handlers. Existing tests already cover the shared Balance-screen handler and role/duplicate-submit guards.
- Journal parity remains unimplemented and intentionally unspecified: the compiled APK contains a route reference for journals, but the React Native app has no standalone `journal_entries` / `general_journal` table or journal screen. Existing customer/broker ledgers and `audit_logs` are not equivalent evidence of a double-entry general journal. No journal schema, posting rules, or guessed accounting behavior was added.
- Other Dakhlak transfer variants remain unconfirmed; current evidence supports only the three account-transfer paths above. The compiled APK does not expose editable Flutter/Dart source, so route names alone cannot settle workflow semantics.
- No production, Supabase, server, or APK changes were made. CI must be checked against the new test commit; this is not device validation.


## Phase 1/5 — installation, cold start, offline entry, and backup/restore validation (2026-12-22)
- Repository/source inspection confirms the conversion branch defaults to EXPO_PUBLIC_LOCAL_ONLY unless explicitly set to false; supabase.ts therefore leaves the Supabase client null in the normal local build.
- AuthGate short-circuits fresh local-only startup with a distinct local-only-owner identity and does not require a cached server session, profile, or server device approval. The application root wraps the app in SQLiteProvider and runs initializeDatabase before the authenticated screens render.
- Backup source inspection confirms a consistent SQLite read transaction for the database snapshot, media-file existence checks, and a versioned JSON manifest. Restore validates the v3 table manifest and row counts, checks required core tables and embedded media references before mutation, restores dependency tables in order, restores audit history last, and cleans up extracted media if restore fails. Older v1/v2 backups remain accepted with reduced-validation warnings.
- Added a regression test asserting the fresh-install local-only startup path, Supabase bypass, synthetic local identity, and SQLite initialization ordering. Commit: 9ff4441be7ae02ef100da3e7f12f2d413b0bc700.
- CI for the immediately preceding source revision (commit ef1ae0744ad2b33ff90a60d5d7dfd8b59e85203e) completed successfully: TypeScript check and accounting tests both passed. The new startup regression test still requires its own CI result.
- NOT device-verified: actual Android installation, force-stop/cold relaunch, airplane-mode interaction, backup file sharing, destructive restore, and post-restore data/media inspection. These require running the app on a physical/emulated Android device; GitHub source checks cannot establish them. No APK was built and no production/server configuration was changed.


## Phase 2/5 — Dakhlak screen and workflow parity audit (2026-12-22)
- Re-read the compiled APK reverse-engineering notes and current React Native navigation/screen dispatcher. The supplied APK is Flutter AOT; no editable Dart source is present, so route strings cannot establish business-rule parity.
- Confirmed dedicated React Native routes/screens for customers, brokers, exchange, remittances, payments, expenses, reports, balance, reminders, activity, backup, products, sales invoices, settings, appearance, PIN, employees/devices, and support.
- Classified product catalogue and sales invoice support as partial; purchase invoices/supplier payables, standalone double-entry journal, managed category master, full unit catalog/conversions, Dakhlak transfer taxonomy, and confirmed dashboard/report formulas remain unresolved.
- Explicitly documented that party ledgers/audit logs are not a general journal, account transfers are not automatically cash transfers, and local backup is not Dakhlak cloud-backup parity.
- Added detailed matrix and acceptance evidence requirements in `dakhlak-port/SCREEN_PARITY_AUDIT_2026-12-22.md` (commit 20fc83d483aa3961c85def435c725431b7f2fd39).
- No feature behavior was guessed or changed in this audit. No APK was built and no production/server/Supabase resources were changed.
- This is a source-level parity inventory, **not** a full parity sign-off. Field-by-field and role-by-role verification still needs a running Dakhlak app or source screenshots/videos plus expected accounting examples.


### Phase 3/5 — standalone journal decision and accounting rules (2026-12-22)

- Inspected the live conversion-branch SQLite schema and navigation source. Confirmed party-specific ledgers (`customer_ledger`, `customer_manual_ledger`, `broker_ledger`, `broker_exchange_ledger`, `broker_payment_ledger`) and `audit_logs`; no `journal_entries`, `journal_lines`, or standalone general-journal screen exists.
- Decision: retain Dakhlak's journal route as a separate general-journal parity requirement. Do not describe party subledgers, cash movements, or audit logs as a double-entry general journal.
- Documented a safe target model: journal header/lines, explicit chart of accounts, balanced posting invariant, currency-model prerequisite, atomic writes, posted-entry reversal rather than silent mutation, deterministic source identities/idempotency, auditability, role/offline behavior, and trial-balance acceptance tests.
- No journal table, UI, generated chart of accounts, opening balance, migration, or auto-posting was implemented. Existing operational entries must not be mapped to debit/credit accounts until Dakhlak screens, account catalogue, representative balanced examples, currency rules, and correction/period-lock behavior are supplied or verified.
- Design record: `dakhlak-port/STANDALONE_JOURNAL_DESIGN_2026-12-22.md`, commit `95befd903b3c9a13b447e2f466cdd310dbb19c27`.
- No APK, production/Supabase, server, or existing HesabKetab app changes were made.


### Phase 4/5 — cash and remittance settlement reconciliation audit (2026-12-22)

- Consolidated source review of local cash counts/movements, center and broker physical-cash RPCs, broker account settlement, daily opening/closing, remittance PAID/CANCELLED postings, forwarding, and post-merge terminal audit.
- Decision: keep physical cash, counted cash, customer/broker settlement balances, and remittance posting roles separate. Account-to-account transfers and PAID status are not proof of physical cash handoff. Offline center cash remains an estimate where server opening balances/other-device activity are unavailable.
- Confirmed unresolved high-priority broker physical-cash sign contradiction: app and broker settlement ledger use RECEIVE = negative broker balance and PAY = positive, but physical-cash RPC currently applies the opposite signs. This can affect broker physical-cash display and daily close. No production correction or deployment was made.
- Confirmed additional open issues: customer-originated remittance fee ownership; legacy forwarded incoming rows without canonical forwarded broker UUID; server-first terminal status/local-ledger failure window; read-only PAID audit that reports but does not repair; reconciliation existence checks that do not validate full semantic posting tuple; forwarded PENDING edit can leave stale forwarded principal postings; and historical broker-to-broker zero-sentinel server summary gap.
- Existing branch-only center cash migration excludes canonical forwarded incoming payouts from center cash, but is not deployed and does not resolve legacy identity rows.
- Added detailed issue register, non-inference rules, recommended posting boundaries, and required scenario matrix in `dakhlak-port/CASH_REMITTANCE_RECONCILIATION_AUDIT_2026-12-22.md`, commit `a7e48cb9b6fe9732bf988bde0df338ca2ec8900d`.
- **Status: not financially signed off.** No code behavior, live data, production/Supabase schema/function/RLS, migration deployment, or APK was changed. Fixes require verified business semantics, reviewed non-production SQL workflow, and scenario tests.


### Phase 5/5 — dashboard KPI definitions (2026-12-22)

- Inspected the current `Dashboard`: it shows user/role, server connectivity and module navigation; it does not calculate exchange-house financial KPIs.
- Inspected `ReportsScreen` and `calculateWeightedFxProfit()`. Existing report data supports pair-wise buy/sell turnover, weighted-average realized FX result with matched/unmatched sell quantities, PAID remittance fee income, general expenses, broker commission allocation, employee fee/expense subtotals, and categorized operational activity.
- Recorded conservative formulas and display boundaries: group by currency or currency pair; never add unlike currencies; keep turnover separate from cash and profit; label fee-minus-expenses as a limited subtotal rather than net profit; show unmatched sales; respect employee/assigned-broker visibility and data freshness.
- Explicitly deferred unsupported KPIs: available cash, consolidated net profit, cross-currency total balances, remittance physical-cash flow totals, supplier/payable balances, and treating count variance as income. Cash/fee attribution and settlement reconciliation are not signed off.
- Added `dakhlak-port/DASHBOARD_KPI_DEFINITIONS_2026-12-22.md`, commit `2f45c6b4eae6d5a1a699bbc077245fbb3c47ac0b`.
- No dashboard UI, formula implementation, schema, server function, production data, or APK was changed. Exact Dakhlak dashboard parity remains unverified without screenshots/expected examples from the original app.


### Broker physical-cash sign correction — branch implementation (2026-12-22)

- Implemented a new branch-only migration, `supabase/migrations/20261222120000_fix_broker_physical_cash_payment_signs.sql`, by preserving the latest broker physical-cash RPC and changing only the broker-perspective payment signs: `RECEIVE` subtracts from broker physical cash; `PAY` adds to it.
- Added a regression test in `app-rn/tests/accounting.test.cjs` that verifies the migration changes only this targeted expression and preserves the rest of the prior function definition.
- Commits: migration `8f67ca9daa42b181a55ae974572d05de38d92278`; regression test `f521ec0297bdebfccb7feabbddf0aa4793f89175` (assertion hardening `a55f092543fc63e100f01f84c41be5f8cba82a6b`).
- **Not deployed.** CI is running for the migration/test commits. No non-production PostgreSQL instance is connected here, so runtime SQL behavior, role authorization, and scenario-level balances are not yet validated. Do not deploy to production based on the static regression test alone.


- CI initially exposed a regression-test fixture mistake: the physical-cash RPC is defined in `20261218130000_broker_physical_cash_balance.sql`, not the later attribution migration. Corrected the new migration to derive from the actual RPC definition and updated the test to compare against that exact source. The earlier failed run is retained as evidence; the corrected commits are awaiting a fresh CI run.
