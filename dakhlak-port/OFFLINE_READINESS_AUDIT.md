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
- The app imports Supabase client and sync orchestration at the application level, but the conversion branch defaults to a distinct local-only owner mode: the Supabase client is not created, CloudSyncContext is disabled, and server-only destinations are hidden. Server-backed employee identities and shared multi-device authorization still require the existing HesabKetab server.
- Standalone local-only startup no longer requires a previous server login: it uses a clearly labelled synthetic local manager identity and does not impersonate a server-authenticated employee. This identity is local to the device and has no server authorization or cloud sync.
- Center cash online uses `get_center_cash_balance`; broker physical cash uses `get_broker_physical_cash_balances`. The local center figure is explicitly only an estimate, not an authoritative cash count.
- In BalanceScreen, employee personal cash currently reports an error when Supabase is absent instead of deriving a clearly labelled local estimate. Do not substitute broker account receivables for physical cash.
- Local-only daily opening and counted-closing records are now stored in the device-local `local_cash_counts` table. The UI shows local history, but system closing and variance remain uncomputed; this is a count log, not a complete cash reconciliation. Server-backed mode continues to use the existing server cash RPCs.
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

## Application root / first-launch authentication inspection

- `AuthGate` restores a cached Supabase session and cached server profile. If neither exists, the app renders the email/password sign-in screen; sign-in calls `supabase.auth.signInWithPassword`. The current flow therefore cannot launch a brand-new installation as a standalone local owner.
- Even with a cached session, offline entry requires a cached active `user_profiles` record and a cached device approval matching the current device fingerprint. This is appropriate for the existing multi-user server product, but it is not the requested standalone local-first experience.
- The app automatically starts bidirectional sync while a valid profile/session is active, and the CloudSync context exposes manual sync. A local-only mode must disable both the automatic sync effect and the context action; merely setting an `offlineMode` banner is insufficient.
- `app-rn/supabase.ts` currently creates a client by default from built-in public project URL/key unless environment overrides are supplied. For the offline conversion build, add an explicit compile-time local-only switch that prevents client creation, rather than relying on an unset `.env` or on airplane mode. This must be isolated to `dakhlak-conversion` and must not alter production configuration.
- Safe next code change: implement a compile-time `EXPO_PUBLIC_LOCAL_ONLY=true` guard in the Supabase client module, then add a local-owner startup path in `AuthGate` that creates a device-local identity/profile with manager-like local permissions but a distinct `local_only` marker. Every server sync entry point must refuse to run for that marker. No local-only identity may be uploaded or presented as a Supabase-authenticated account.
- Do not implement a local-only manager by simply faking a Supabase session or by bypassing the existing employee device checks. Local-only mode is a distinct single-device profile, and employee roles remain unavailable until the later server phase.
- This design was recorded only; no app source changes or device tests were made in this inspection.


## Standalone local-owner mode — first implementation slice

- Added `EXPO_PUBLIC_LOCAL_ONLY` guard to `app-rn/supabase.ts`. On `dakhlak-conversion`, local-only is the default unless the variable is explicitly set to `false`; in local-only mode the Supabase client is not created at all.
- Added a local owner profile at startup in `AuthGate` (`local-only-owner`, role `admin`, active, no broker assignment). It is a device-local identity, not a Supabase session and not an employee identity. The device approval gate is bypassed only for this distinct local-only marker.
- Disabled the `CloudSyncContext` provider action in local-only mode and replaced the reconnect banner with a clear standalone-local notice. Because the Supabase client is `null` in this build, screen-level `if (supabase)` remote paths are also unavailable.
- `.env.example` now sets `EXPO_PUBLIC_LOCAL_ONLY=true` and documents that the server phase must explicitly set it to `false` after separate approval.
- Source commits: `7193f5b` (client guard), `979c701` (local owner startup and sync isolation), `3fecfa6` (env example), `23859f6` (local-only default).
- Static repository readback confirms the import, local identity, and null sync provider are present. GitHub Actions run `50884659021` was observed in progress for the local-only-default commit at audit time; no passing result is claimed yet. Runs for the intermediate commits were cancelled by newer pushes.
- Not yet validated: clean-install first launch, persistence after restart, all screen interactions with no network, and full TypeScript/runtime behavior on a device. No APK built. No Supabase branch, production access, server change, or charge occurred.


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

- Local-only remittances can now transition from `PENDING` to `PAID` or `CANCELLED` offline. The status change, related broker-ledger entries, and local audit log are atomic in SQLite; terminal states are locked against further transitions. `PAID` is explicitly accounting/status-only and does not create physical-cash movements. Server mode retains authoritative server-state/concurrency checks.

- Refinement: the offline center cash estimate uses the latest locally recorded opening count per currency, then adds only explicitly classified center cash movements dated on/after that opening. Server-only opening balances and unclassified remittance settlements remain excluded; this is still not a fully reconciled cash balance.


### Latest local opening baseline correction (2026-12-22)

- Corrected the offline center-cash estimate to use the **latest** locally counted opening for each currency as its baseline, then add only center-scoped, explicitly classified movements on or after that date. Using the earliest opening would carry forward a stale baseline after a later daily opening count and could overstate or understate the current estimate.
- The estimate remains partial: unclassified remittance settlements, server-only balances, and other unimplemented cash sources are excluded. It is not an authoritative cash balance or a counted closing.
- Added a regression assertion requiring descending opening-date selection. Latest source commit at this note: `f9ff5a8`; CI result must be checked separately.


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

- Payment and expense save handlers use synchronous in-flight refs acquired before awaiting SQLite, preventing rapid duplicate taps. Both release the lock in `finally`.
- Editing requires exactly one affected row from the UPDATE before related broker-ledger cleanup/reposting or local cash attribution/movement replacement. Missing or unauthorized stale edits abort before those dependent changes.
- Regression tests cover both forms. GitHub Actions run `51001885617` for commit `232268454282d1cca4ace1e49ff2daeafddd0917` passed TypeScript check and accounting tests. Automated CI does not establish physical-device or airplane-mode validation.


### Customer, broker and remittance save integrity — CI verified (2026-12-22)

- Customer/broker deletion is now reference-safe and atomic: linked financial or remittance records prevent deletion; broker-linked expenses are also checked through `canonical_broker_links`. Successful deletion verifies one affected row and writes an audit snapshot. Employee deletion is blocked and repeated taps are serialized.
- Remittance create/edit is protected by a synchronous save lock acquired before the first async operation. Pending status and edit permissions are rechecked within the transaction before dependent ledger changes.
- Regression tests cover these paths. GitHub Actions run `51003836203` for commit `261d6754c1658300b837cb02c3b218e43bdd4864` passed TypeScript and all 62 accounting tests. Automated CI does not replace device/airplane-mode validation.


## CI-verified local mutation integrity (2026-12-22)

- Payment and expense create/edit paths use synchronous save locks and require exactly one affected row for edits before replacing related ledger/cash attribution rows. Their delete paths are manager/ownership guarded, serialized, transactional, clean dependent broker/local-cash rows and retain audit snapshots.
- Customer and broker deletion is reference-safe and transactional. Financial/remittance references prevent deletion; broker-linked expenses are checked through canonical broker identity. Successful deletion verifies one affected row and preserves an audit snapshot; employee deletion is blocked.
- Remittance create/edit uses a synchronous save lock before its first asynchronous operation and rechecks pending status and edit permissions inside the SQLite transaction. Existing local terminal status transitions retain their separate atomic pending-status guard.
- Customer-to-customer, broker-to-broker and BalanceScreen account transfers use synchronous duplicate-submit locks while preserving atomic equal-and-opposite account ledger entries and avoiding physical cash movements.
- Exchange rate save, trade save/edit and local-only trade deletion share a synchronous mutation lock. A stale trade edit aborts before dependent broker-ledger replacement unless exactly one parent trade row is updated.
- GitHub Actions run `51004751108` for commit `9e75f14ddefdcf97523a4d213b86ba9045b40885` passed TypeScript and all 65 accounting tests. Automated CI is not physical-device/airplane-mode validation and does not establish full Dakhlak feature parity.


## Customer ledger and remittance action concurrency — CI verified (2026-12-22)

- Customer manual-ledger adjustments now prevent rapid duplicate inserts through a synchronous in-flight lock.
- Remittance status changes use per-record locks in both local and server modes; local conditional pending-state updates and server-authoritative transition guards are preserved. Remittance forwarding is also serialized against duplicate taps.
- Tests cover these safeguards. GitHub Actions run `51005527955` for commit `45757999bee6aa49173df3a32de446fe51771fcf` passed TypeScript and all 67 accounting tests. This does not replace real-device/airplane-mode verification.


## Customer/broker profile stale-edit guard — CI verified (2026-12-22)

- Customer and broker profile edits now require exactly one affected SQLite row before updating the selected profile in UI state. Missing or unauthorized stale edits abort instead of appearing successful.
- Regression tests cover both flows. GitHub Actions run `51005903153` for commit `c89b407b9838367cce49e1fa864164dc66150813` passed TypeScript and all 68 accounting tests. Device validation remains outstanding.


## Customer/broker profile stale-edit protection — CI verified (2026-12-22)

- Customer and broker profile edits now require exactly one affected SQLite row before updating selected profile state. Missing or unauthorized stale edits abort.
- Regression tests cover both paths. GitHub Actions run `51005903153` for commit `c89b407b9838367cce49e1fa864164dc66150813` passed TypeScript and all 68 accounting tests. This is automated CI validation only.


## Exchange report exports (2026-12-22)

- Exchange profit/loss export is grouped by currency pair and includes matched and unmatched sale quantities, result amount and result currency. GitHub Actions run `51007168556` passed TypeScript and accounting tests.
- Pair-wise turnover export includes transaction count and buy/sell volumes in both currencies for each pair. Its regression test was added; CI is pending.
- Both exports reflect the currently loaded trade dataset only. They are not proof of physical cash, settlement completion, or a full reconciliation. Device validation and APK parity remain outstanding.


## Financial report export coverage (2026-12-22)

- Added CSV exports for general expenses by currency, broker fee income by broker/currency, and employee fee income, expenses, and net by employee/currency.
- Regression tests assert report columns and source mappings. GitHub Actions run `51010387207` passed dependency installation, TypeScript, and accounting tests.
- Currency-pair turnover export passed CI run `51007425489`; exchange profit/loss export passed CI run `51007168556`.
- Reports reflect currently loaded local records and filters only. They do not establish physical cash, completed settlement, or complete reconciliation.


## Fresh-install offline startup source audit and backup restore fix — CI verified (2026-12-22)

### Startup path inspected
- `Root` loads bundled Vazirmatn font assets and local appearance/language settings from SecureStore before mounting the SQLite provider. The SQLite provider runs `initializeDatabase` before the security and authentication gates.
- On a fresh install, `SecurityGate` asks the user to create a 4–8 digit local PIN and stores it in device SecureStore; this step does not require an account or server response.
- In default local-only mode, `AuthGate` creates the clearly labelled `local-only-owner` identity, sets the local manager profile and approved local device state, and bypasses Supabase session, profile and device-approval requests. The provided cloud-sync context is null.
- Source inspection therefore finds a viable no-login/no-network first-launch path. This is a source-level finding only: an actual Android cold start in airplane mode, database initialization, restart and upgrade still must be tested on a physical device.

### Backup media manifest validation
- The restore path now validates all embedded media entries and builds the embedded-path manifest before checking legacy media references or writing restored files. This fixes the previous ordering bug where valid embedded media could be mistaken for missing legacy paths.
- Latest branch head: `8e5a7e468c60c7297086d829b7736b625dfbe2eb` (`Fix embedded media manifest validation`). GitHub Actions run `51015213693` completed successfully: dependency installation, TypeScript check and accounting tests all passed.
- This CI result validates the configured automated checks only; restore behavior on a real device and compatibility with real backup files remain to be exercised.


## Backup media manifest validation — CI verified (2026-12-22)

- Restore now validates the embedded media manifest before writing media files or changing SQLite tables. A media reference supplied by the backup must either match an embedded file or resolve to an existing local file (legacy backup behavior).
- The manifest is checked before file extraction; embedded paths are collected first so valid references are not incorrectly rejected before extraction.
- GitHub Actions run `51015213693` for commit `8e5a7e468c60c7297086d829b7736b625dfbe2eb` passed. This is automated CI validation; restore behavior still needs physical-device testing with both current and legacy backup files.
- Remaining hardening opportunity: duplicate embedded `originalPath` entries and cleanup of extracted media if the subsequent database transaction fails have not been specifically covered by a device-level test.
