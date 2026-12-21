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
| Accounts | Map to reviewed HesabKetab account/financial-record concepts; confirm exact semantics before writes | Needs mapping |
| Currencies | Reuse existing HesabKetab `exchange_rates`, `rate_history` and `exchange_transactions` | Manager rate create/edit/delete, employee read-only rates, rate history, and multi-currency trade flow already exist in the React Native foundation; Dakhlak-specific currency catalogue/precision parity and device validation remain open |
| Exchanges | Map to existing exchange/remittance workflows only after field/permission review | Needs mapping |
| Journals | Map to supported financial record types; preserve audit identity | Needs mapping |
| Products | Manager-only React Native catalogue on existing `products` table; create/edit/search; existing SQLite outbox sync | UI implemented with barcode uniqueness and manager-only enforcement; read-only stock summary now shows product count, total units, purchase-value estimate, potential sale value and zero-stock count; device and sync validation pending |
| Invoices | React Native sales invoice uses `account_transactions`, `transaction_items`, stock decrement, `customer_manual_ledger` receivable and linked `payments` receipt | Initial sales flow, read-only list of 50 most recent sales invoices, and read-only invoice detail dialog (line item, quantity, unit price, line total), printable sales invoice document, and PDF/XLSX export of the latest 50 sales invoice history rows implemented on conversion branch; The latest workflow run for unit-aware product reporting was cancelled (not passed). A follow-up code change now shows each product's actual unit in the invoice product picker; PDF/Excel export of the filtered inventory is also implemented. A CI TypeScript error in the invoice-detail SQL string was traced to nested single quotes and corrected with a template literal; the latest branch workflow is running, and device/end-to-end sync validation remains pending. Invoice edit, purchase invoices, and non-AFN currencies remain open |
| Transfers | Map to remittance/transfer records with broker ownership and RLS intact | Needs mapping |
| Categories | Reuse existing category definitions where present | Needs mapping |
| Units | Product-level unit label stored on the existing local `products` record and carried by its existing sync record | Added editable unit field (default `عدد`) with backward-compatible SQLite migration; product list, sales invoice cart/detail/print and product-sales report display units; invoice-line unit snapshot preserves historical unit labels if product unit later changes; report aggregates quantities separately by unit; device and cross-device sync validation pending |
| Reports | Rebuild from authorized HesabKetab records and existing report logic | Existing financial report remains read-only; added sales-by-product breakdown with quantity, gross total and invoice count, date filtering, employee visibility rules, and CSV/export menu; device and accounting-validation pending |
| Dashboard analytics | Rebuild from HesabKetab-authorized aggregates | Needs mapping |
| Local SQLite / offline use | Reuse the existing local database and sync inbox/outbox design | Needs implementation review |
| LAN database server/client | Not assumed to be part of HesabKetab; assess separately before deciding whether to reproduce | Not planned yet |
| Cloud backup | Do not reuse Dakhlak backup service; assess existing HesabKetab backup/export facilities | Needs mapping |

## Implementation sequence
1. Inspect existing HesabKetab tables, local SQLite schema, role checks, and sync contract.
2. Extend the isolated `app-rn` conversion branch while retaining the existing HesabKetab Supabase client and auth/sync foundation.
3. Implement feature groups in small increments, validating manager and employee/broker permissions independently.
4. Validate invoice detail/print and unit display on device; implement invoice editing and post-invoice settlement only after linked payment and balance behavior is verified. Purchase invoices require an explicit supplier/payables mapping because the current account_transactions schema links only customers; do not write purchases into the sales/customer ledger. Then map remaining Dakhlak sections.
5. Run type checks, unit tests, source scans for legacy Dakhlak hosts, and packaged-artifact scans before release. The checks workflow is configured to include `dakhlak-conversion`.

## Acceptance criteria
- No Dakhlak backend host, API key, auth endpoint, or backup endpoint is used.
- All remote data access goes through the existing HesabKetab Supabase project.
- No service-role/secret key is shipped in the app.
- RLS, device approval, manager/broker permissions, and broker assignment remain enforced.
- Offline writes remain queued safely and are not discarded on sync rejection.
- Every implemented screen has a verified data mapping and role-specific test coverage.
- No APK build is triggered before the user requests it.
