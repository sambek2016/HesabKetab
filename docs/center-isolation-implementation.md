# Center isolation implementation audit

Branch: `feature/center-isolation`  
Base: `react-native-port` at `6218da3accd389479889e0299e321d0cab38bfff`

## Safety boundary

This branch is an isolated development branch. No production schema, Auth user, financial row, storage object, or active manager account has been changed. Do not apply migrations to the live Supabase project until the full migration and regression plan has been reviewed and explicitly approved.

The existing manager must keep the same Auth user ID, email/login, password, role, device approvals, permissions, and historical records. Existing records must remain attached to the original center; no destructive backfill or data reset is permitted.

## Confirmed current architecture

- `public.user_profiles` has `admin | employee` roles and no center/tenant key.
- The current live project reports 1 active admin, 2 employee profiles, 13 public tables, and 77 `financial_records` rows. Counts only; no user identifiers or financial payloads were read for this audit.
- `public.is_active_admin()` is global: it checks whether the caller is an active admin, not which center owns the data.
- Existing admin RLS policies on `financial_records`, `broker_accounts`, `broker_account_sources`, `daily_cash_openings`, `daily_cash_closings`, `activity_logs`, `user_profiles`, device settings and support flows are not tenant-scoped.
- `financial_records` is a shared JSON record store. Current uniqueness is based on `source_table, local_id, origin_device_id`; it has no tenant key.
- Broker identities and employee assignments are global UUID relationships.
- The mobile sync code uploads many SQLite tables into `financial_records`; offline queue/outbox and local SQLite account switching must also be considered.
- `create-employee` creates employee Auth users, but there is no center-creation flow.
- RPCs, triggers, storage policies, push notifications/outbox, activity history, daily cash functions, and remittance helpers also need tenant checks.

## Required design

1. Add a first-class `centers` table with immutable UUID identity and creator/creation metadata.
2. Add `center_id` to profiles and every center-owned server table. Add tenant identity to broker accounts, broker aliases, financial records, daily cash, activity, device controls, support (if center-visible), push routing and other tenant-owned records.
3. Backfill every existing profile and every existing row to one legacy center, using the existing active manager as its owner. Preserve all row IDs, payloads, timestamps, and relationships. The backfill must be deterministic and fail closed if ownership is ambiguous.
4. Replace global admin authorization with a private helper that verifies active admin AND matching `center_id`. Employee authorization must verify the employee's center and assigned broker belong to the same center.
5. Audit and replace every RLS policy, view, RPC, trigger, Edge Function, storage policy and push query that reads or writes tenant-owned data. A client-supplied `center_id` is never trusted as authorization.
6. Create a new manager through a server-side Edge Function. Only the current center admin may request it. Create a separate Auth user, profile, and empty center atomically or with compensating cleanup. Never update or reassign the caller's profile.
7. Partition local SQLite data and pending sync outbox by authenticated center/account. A sign-in to another center must never upload or display the previous account's unsent rows. Do not delete existing local data as a shortcut.
8. Add regression tests for cross-center SELECT/INSERT/UPDATE/DELETE, broker alias collisions, forwarded remittances, receipts/photos, daily balances, activity, notifications, offline queues, and account switching.

## Implementation sequence

- Phase A: inventory all public tables, RLS policies, SQL functions/triggers, storage buckets/policies, Edge Functions, and every mobile query/sync table.
- Phase B: design additive tenant schema and a non-destructive legacy-center backfill; validate on a disposable Supabase branch/database.
- Phase C: implement tenant-aware SQL helpers, policies, RPCs, triggers, and storage rules; add automated cross-tenant denial tests.
- Phase D: implement server-side center creation and account-scoped mobile UI/session/local-sync behavior.
- Phase E: run migration rehearsal, data-count and relationship checks, security advisors, and full build/tests; only then prepare a production migration for explicit approval.

## Current status

Audit has confirmed that adding only a UI or a new Auth user would be unsafe. No production changes have been made. Implementation is intentionally gated on completing the table/function/storage/sync inventory and validating the legacy-center backfill.


## Additional audit findings (2026-12-22)

- The live public schema currently contains 13 application tables: `user_profiles`, `user_devices`, `device_access_settings`, `financial_records`, `broker_accounts`, `broker_account_sources`, `activity_logs`, `daily_cash_openings`, `daily_cash_closings`, `push_devices`, `remittance_push_outbox`, `remittance_number_counters`, and `support_tickets`.
- Storage has tenant-sensitive object policies for customer photos and remittance receipts. These are part of the isolation scope; simply adding `center_id` to financial rows would not be sufficient.
- Financial-record triggers create activity history, enforce employee identity, generate remittance tracking numbers, and enqueue push events. They must propagate and validate tenant identity.
- The current `create-employee`, `delete-employee`, and `update-employee-account` Edge Functions authorize callers by checking only `role='admin' AND active=true`. They do not check a center membership. This must be fixed consistently before any second manager can safely coexist.
- The push dispatcher uses service-role access and currently selects events/devices/profiles without a center boundary. Its event-to-recipient routing must be tenant-bound.
- The current mobile sync orchestrator uploads pending work and then pulls/merges server data. It has no account/center parameter itself; the caller and SQLite schema must be audited to ensure queues are partitioned and never replayed under another login.
- The current Supabase client persists one auth session in SecureStore. Account switching and local database separation need explicit design and regression coverage.

These findings are from schema/policy/function definitions and code inspection. No financial payloads, emails, passwords, or user IDs were read.


## Mobile local-data isolation audit (2026-12-22)

A targeted review of `app-rn/App.tsx` and `app-rn/sync-orchestrator.ts` confirms a blocking local-isolation issue:

- The app mounts one fixed SQLite database, `hesab-ketab-rn.db`, outside the authenticated session boundary. The database contains business tables (customers, ledgers, rates, transactions, payments, expenses, remittances, brokers) as well as `cloud_sync_inbox`, `cloud_sync_outbox`, `cloud_sync_links`, broker identity mappings, and sync state.
- The outbox primary key is only `(source_table, local_id)`; it has no account or center key. Upload reads pending rows from that shared outbox and sends them using whichever `session.user.id` and profile are currently active.
- Sync links and inbox rows are also not center/account keyed. Pull/merge and Realtime subscriptions are started for the current session while operating on the same local database.
- Sign-out clears cached session/profile/device-approval credentials and the local auth session, but does not partition or archive the SQLite business database. Therefore signing in as another center on the same installation could expose prior local rows or replay queued writes as the new user unless local storage is redesigned first.
- The root `SQLiteProvider` currently wraps the auth gate and uses the fixed database name, so safe account partitioning is an architectural change, not a small column addition. Existing users' current database must be preserved as the legacy center database; no rename/delete/clear operation is allowed until a verified, restart-safe migration/backup strategy exists.
- The sync orchestrator itself is a generic three-callback runner. The tenant boundary must be enforced in the caller, database selection, every query and server RLS—not by assuming the orchestrator provides isolation.

### Required mobile implementation gate

Before enabling a second center:
1. Resolve the active authenticated identity and verified center before opening a center-specific SQLite database.
2. Preserve the existing `hesab-ketab-rn.db` as the legacy center's database, including all queued outbox/inbox rows and local media paths.
3. Give each new center a distinct database namespace derived from a server-verified immutable center UUID (never a user-editable label or untrusted metadata).
4. Scope SecureStore cached profile/session/device approval to the matching account and center; prevent offline fallback from one account being accepted for another.
5. Ensure sync, inbox merge, links, realtime channels, media uploads, backups, and notifications operate only against the verified active center.
6. Add tests for switching accounts while online/offline, pending outbox rows, app restart, revoked sessions, and legacy database preservation.

This confirms that implementing only the server schema or a "create center" button would still be unsafe. The feature remains gated until both server-side tenant enforcement and this local database partition are implemented and tested.


## Live policy, trigger, RPC and migration inventory (read-only, 2026-12-22)

A second read-only inventory against the configured Supabase project confirmed:

- 13 application tables in `public`.
- 44 RLS policies in `public` and 5 policies on `storage.objects`.
- 34 routines across `public` and `private`.
- 18 triggers across the application schema.
- 1 active admin profile. No profile identifiers or financial payloads were retrieved.
- The repository contains 82 SQL migration files, while the live migration ledger reports 68 applied migrations. This migration-history drift must be reconciled before any deployment; filenames alone cannot be treated as proof that the live database matches the branch.

The trigger inventory shows tenant-sensitive behavior on `financial_records`: push event enqueue, activity capture, employee identity and cancellation guards, terminal-state protection, tracking-number uniqueness, and updated-at maintenance. Additional triggers enforce employee device and broker-assignment rules. These routines must preserve their existing behavior while deriving tenant ownership from trusted server-side relationships.

The live routine inventory includes admin broker identity/assignment RPCs, device-control RPCs, cash-balance and pending-remittance RPCs, receipt read markers, tracking-number reservation, Auth profile synchronization, storage authorization helpers, and RLS helper functions. Each must be reviewed for tenant predicates and SECURITY DEFINER search-path/authorization safety; adding a tenant column alone does not constrain a SECURITY DEFINER function.

The five storage policies currently authorize customer-photo and remittance-receipt access through global admin or broker/record relationships. Tenant enforcement must validate the center of both the object path's canonical financial record and the authenticated profile. Existing object paths and stored media must remain intact during the legacy-center backfill.

The live Edge Function inventory confirms:
- `create-employee`, `delete-employee`, and `update-employee-account` are active with JWT verification enabled.
- `dispatch-remittance-push` is active with JWT verification disabled. Its webhook/event authenticity and tenant routing must be verified before adding center-aware recipient selection; it must not accept an arbitrary event identifier as sufficient authorization.

### Migration-history reconciliation gate

Before authoring or applying a production migration:
1. Compare every repository migration filename/version with the 68 live ledger entries, including duplicate legacy numeric prefixes and timestamped migrations.
2. Identify any migrations present in the repository but absent from the live ledger, and any live versions absent from the checked-out branch.
3. Confirm the actual live definitions of every table, index, constraint, policy, routine, trigger, bucket and storage policy against the intended migration sequence.
4. Rehearse from a database branch matching the live schema; do not infer a safe baseline from the repository's migration directory alone.

No DDL, DML, Edge Function deployment, Storage change, or Auth operation was executed during this inventory.

## Migration reconciliation and tenant-column check (read-only, 2026-12-22)

The branch tree and live migration ledger were fetched again and compared by normalized migration name:

- Repository: 82 migration files.
- Live ledger: 68 applied entries.
- Live ledger entries with a normalized repository filename match: 52 (mapping to 51 unique repository filenames because one live migration name is recorded twice).
- Repository filenames without an exact live-ledger name match: 31.
- Live ledger entries without an exact repository filename match: 16.
- No duplicate normalized migration filenames were found.

This is a name-level comparison only, not a claim that the 35 files are unapplied or that the 20 live entries are missing SQL. Several entries are clearly legacy-numbered files whose live ledger versions use timestamped versions or different names. Other live-only names (for example, broker cash attribution, receipt-read state, and push-routing changes) need their SQL definitions located in repository history or compared against current live definitions. The current directory cannot safely be replayed as-is.

A read-only information_schema.columns query across all 13 application tables confirmed that none currently has a center_id or tenant_id column. The existing global user_profiles, financial_records, broker, activity, cash, push, and support structures therefore do not yet provide a relational tenant boundary.

### Required next reconciliation work

- Map each live ledger version to its exact source SQL/commit, including renamed legacy migrations.
- For every live-only ledger name, locate the corresponding SQL in Git history or document the live-only change and reproduce its definition in a clean baseline if needed.
- Compare the actual live definitions (not just names) for policies, routines, triggers, indexes, constraints, and storage policies against the intended baseline.
- Only after the map is complete, create a disposable database branch from the live schema and rehearse additive center schema/backfill plus rollback/restore checks.

No production migration, SQL write, Auth operation, Edge Function deployment, or Storage mutation was performed. The feature remains unimplemented and production deployment remains blocked pending explicit approval.


## Re-run reconciliation and live schema confirmation (2026-12-22)

The repository tree and live migration ledger were fetched again in the same audit pass and compared using a consistent normalization rule (strip the leading numeric/timestamp prefix from repository filenames, then compare the remaining migration name):

- 82 repository migration files.
- 68 live ledger entries.
- 52 live ledger entries have a normalized filename match, mapping to 51 unique repository files.
- 31 repository filenames have no exact normalized live-ledger name match.
- 16 live ledger entries have no exact repository filename match.
- The live ledger contains one duplicate normalized migration name (`allow_forwarded_remittance_payment`) under two distinct versions.

This replaces the earlier preliminary name-comparison counts above; a subsequent duplicate-aware check also clarified that the 52 matched ledger entries map to 51 unique files, and that 31 (not 30) repository files have no exact ledger-name match. The comparison is still only a naming aid: a matching name does not prove identical SQL, and an unmatched name does not prove a migration was not applied under a renamed/timestamped version. In particular, the live ledger includes later broker cash, receipt-read, and push-routing changes whose exact source must be located or reconstructed from Git history before a replayable baseline can be declared.

A read-only live catalog inventory additionally confirmed:

- None of the 13 public application tables currently has a `center_id` or `tenant_id` column.
- The live `user_profiles` table still contains the global role/profile identity and has no center membership field.
- Admin policies on broker accounts/sources, activity logs, cash opening/closing, profiles, devices, and support continue to use the global active-admin check rather than a center predicate.
- `device_access_settings` remains a singleton configuration (a single boolean-keyed row shape), so it must become per-center without changing the existing legacy setting.
- `financial_records` has no tenant key; activity logs and remittance push outbox also have no center key. Their trigger-generated rows therefore need explicit trusted center propagation.
- The routine inventory includes SECURITY DEFINER functions for admin broker management, device control, cash balances, remittance number reservation, receipt markers, storage access and push enqueue. Each function needs a function-by-function tenant and authorization review; RLS alone will not constrain privileged routines.

These observations reinforce that the existing manager's global authorization and all legacy data must be assigned to one preserved legacy center before a second center is activated. No live definitions were changed, and no Auth, storage, or financial records were modified.


### Duplicate-aware ledger note

The live ledger includes two distinct version entries with the same normalized name, `allow_forwarded_remittance_payment`. Therefore, ledger-entry match counts and unique repository-file match counts differ by one. Migration history must be reconciled by version and SQL content, not by filename count alone.


## Edge Function source review (read-only, 2026-12-22)

The four deployed-function source files in the branch were reviewed directly. This confirms concrete tenant-boundary gaps that must be addressed before center creation is enabled:

- `create-employee` validates the caller's bearer token, then loads only `role,active` from `user_profiles`. It accepts any active admin globally, creates an Auth user with the service role, and updates the new profile without a center membership check or center assignment. Its compensating delete only covers profile-update failure; the new center workflow needs a transaction-like server-side provisioning design and must never mutate the calling manager.
- `delete-employee` validates an active admin globally and selects a target by user ID plus `role='employee'`; it does not prove that the target belongs to the caller's center. It deactivates the profile, revokes devices and bans login while preserving the Auth identity for historical financial references. The archive behavior should be preserved, but every target lookup and mutation must be center-scoped.
- `update-employee-account` also checks only global admin status and target role. Its target lookup, Auth email/password update, duplicate-email check, and profile update are not scoped to a center. These operations must enforce that both caller and target belong to the same verified center before any Auth mutation.
- `dispatch-remittance-push` reads only an `event_id` from the request body, then uses the service-role key to load the event and select push devices/profiles. The handler contains no caller JWT check, shared-secret signature, or webhook authenticity validation. Its database selection also has no center join/check between the outbox event, broker, recipient profile, and approved device. The deployed function's `verify_jwt=false` setting therefore requires a separate authenticated, signed, or otherwise strongly verified invocation contract before it can safely route notifications across multiple centers.

These are source-level findings; this review did not invoke the functions or alter their deployed versions. The existing employee archive semantics and manager account must remain intact while tenant checks are introduced.


## Historical migration source recovery (read-only, 2026-12-22)

The migration-directory commit history was queried with the `react-native-port` ref (the earlier unqualified history request had returned an empty result). This recovered original SQL sources for several live-ledger names that do not exist as exact filenames in the current tree.

Verified historical mappings:

| Live ledger name | Historical repository SQL source | Source commit |
|---|---|---|
| `allow_remittance_receipts_for_assigned_broker_aliases` | `0054_secure_remittance_media_access_by_broker_alias.sql` | `7287ee19816a1181b881c47ba3a9fe5b97b5980e` |
| `add_broker_physical_cash_balance` | `20261218130000_broker_physical_cash_balance.sql` | `82b44337229321dc39da8e569dabe55d16760b5b` |
| `include_customer_cash_payments_in_broker_cash` | `20261218131500_attribute_customer_cash_to_assigned_broker.sql` | `f3c18aaf612ade98ebc5d7a3b9920540b8ab8304` |
| `fix_broker_cash_balance_cte_columns` | `20261218132000_fix_broker_cash_balance_attribution.sql` | `7e05c9f3e02dc68739342d34e366124abc721d04` |
| `use_forwarded_or_original_broker_for_incoming_cash` | `20261218130000_broker_physical_cash_balance.sql` (subsequent correction) | `3e12e57a6a67e4579cbdfc7e3649059a1f129ca8` |
| `route_manager_outgoing_remittance_push_to_broker` | `20261220120000_route_remittance_push_to_broker.sql` | `7626483f1198ef2c5e0963f5824530c85f05d631` |

The historical file `0058_fix_broker_cash_remittance_attribution.sql` was also recovered from commit `2c95b0aec5034f0a954aec6e901183d4b7613125`; it defines the earlier broker cash aggregation function. Its content does not by itself prove the source of the live-only `deduct_broker_expenses_from_cash_balance` entry, so that mapping remains unresolved.

Additional recovered history confirms:
- `20261218160000_broker_remittance_push_notifications.sql` introduced the push devices/outbox schema (commit `50b19c950d18b1d5bdd0af1cfaa3262038a80b2e`).
- `20261218161000_bind_push_tokens_to_approved_device.sql` tightened push token/device binding (commit `6280e7781574f88fc36a860a4ace59d295c18fc1`).
- `20261220130000_route_paid_center_remittance_push_to_creator.sql` added creator-targeted manager-paid notifications (commit `794265865f49a806d6345ef6a57445d993843831`).
- The receipt-payment migration was renamed to match the applied version in commit `5b03ad1bdf8a2f9d704bf9a58936a0bc16da8c13`; a duplicate filename was then removed in commit `97605a28a3b171f1303d59c725f1094b0ddf6ab3`.

This is partial source recovery, not full reconciliation. The remaining live-only entries still require exact SQL source identification or a reconstruction from live catalog definitions and commit patches. In particular, no source file is yet confirmed for the live-only broker-expense cash deduction, remittance delivery/read receipt, receipt rewrite guard, push service-role grant, and manager read-receipt UUID matching entries. No production write was performed.


## Live catalog deepening: policies, routines, triggers, constraints (read-only, 2026-12-22)

A fresh catalog query against the live project confirmed that all 13 public application tables have RLS enabled, but none has `FORCE ROW LEVEL SECURITY`. The application tables still lack center/tenant columns. This is not tenant isolation: current admin policies continue to use the global `is_active_admin()` predicate.

Important additional live findings:

1. **Duplicate permissive push-device policies.** `public.push_devices` currently has two permissive `FOR ALL` policies:
   - `Users manage own approved broker push devices` (newer policy: admin only when broker_uuid is NULL; employee only for assigned broker)
   - `Users manage own approved push devices` (older policy: any active admin can manage their own token rows regardless of broker_uuid; employees match assigned broker)
   
   PostgreSQL combines permissive policies with OR. The older policy therefore weakens the newer admin restriction. The policy set must be consolidated, not merely supplemented. This also illustrates why additive RLS migrations can leave old access paths active.

2. **Global device control.** `device_access_settings` has a singleton primary key and the admin device-limit RPC counts all approved devices globally. `admin_set_device_status` and `admin_set_device_limit` use global admin checks and global counts. A center-aware design must preserve the existing legacy singleton semantics while introducing per-center limits and approvals; it must not silently change the existing administrator's limit or approved devices.

3. **Broker identity RPCs are global.** `admin_register_broker_identity`, `admin_link_broker_source`, and `admin_assign_employee_broker` check only active-admin status. Their source mapping uniqueness is global on `(source_device_id, source_local_id)`; assignments point to globally shared broker UUIDs. These functions need center ownership validation and center-scoped uniqueness in the new model.

4. **Cash and remittance RPCs are not center-bound.** Live definitions of `get_center_cash_balance()` and `get_pending_balance_remittances()` query all eligible records under global admin/employee role checks. `mark_remittance_receipt()` validates the recipient role/broker relationship but has no center identifier or center membership check. `reserve_remittance_number(uuid)` validates a global broker UUID and increments a global per-broker counter. All need center-aware authorization and keys before independent centers can safely use them.

5. **Push trigger still sends unauthenticated event IDs.** Live `enqueue_remittance_push_event()` posts only `event_id` to the deployed dispatcher with a Content-Type header; no request signature or service-to-service authentication is present in this SQL call. The dispatcher previously reviewed from source accepts the ID and uses service-role queries. This must be redesigned as an authenticated, center-bound delivery flow before independent centers are enabled.

6. **Financial identity constraints are global.** `financial_records_device_record_uidx` is unique on `(source_table, local_id, origin_device_id)`; `broker_account_sources` is unique on `(source_device_id, source_local_id)`; `remittance_push_outbox` unique key is `(source_record_id,event_type)`; broker number counters key on broker UUID. New center-specific keys and foreign keys must be introduced without rewriting existing identifiers or risking collision/backfill errors.

7. **Trigger inventory from live catalog.** Business triggers include financial record push enqueue, updated_at, terminal remittance state, cancellation actor, actor email, activity capture, employee identity guard, tracking number uniqueness, one employee device, and employee broker-before-activation. Storage's own platform lifecycle triggers were also returned by the catalog; those are not application tenant triggers and should not be altered as part of this feature.

8. **SECURITY DEFINER routines.** Live catalog returned 34 public/private routines. The center-facing admin RPCs and balance/receipt RPCs listed above use SECURITY DEFINER and currently rely on global role checks. Any future tenant migration must explicitly scope each routine's caller and every target record; RLS alone will not protect a SECURITY DEFINER routine that reads or writes globally.

No data rows, Auth accounts, device approvals, or business records were modified. All queries were catalog-only/read-only.


## SECURITY DEFINER grants and storage bucket review (read-only, 2026-12-22)

A further catalog pass enumerated every SECURITY DEFINER routine, checked effective EXECUTE privileges for anon and authenticated, and inspected storage bucket configuration.

### Routine access observations

- Most user-facing SECURITY DEFINER RPCs are executable by authenticated and not by anon, including admin broker/device RPCs, balance RPCs, receipt marker, device registration, and remittance-number reservation. This does not make them tenant-safe: their function bodies still use global admin/broker/record relationships.
- private.employee_can_write_financial_record(text,jsonb,uuid) currently reports EXECUTE available to anon as well as authenticated. Because it is SECURITY DEFINER, this grant should be explicitly reviewed and narrowed to intended caller role(s), together with schema USAGE, in the tenant security migration. Its body checks employee/broker relationships but has no center predicate.
- public.guard_remittance_tracking_number() also reports EXECUTE for anon and authenticated; it is a trigger routine, not an ordinary application RPC. Its direct EXECUTE grant should be reviewed and restricted consistently with trigger-only use where PostgreSQL permits, without breaking the trigger.
- Trigger routines for employee identity/cancellation/email guards, Auth hooks, push enqueue, and device enforcement are not directly executable by anon or authenticated in the inspected privilege check.
- All inspected SECURITY DEFINER routines set an explicit search_path (empty, except the RLS event-trigger helper which uses pg_catalog). Keep this hardening in replacement definitions and fully qualify object references.

The privilege query used PostgreSQL effective has_function_privilege checks. This is a grant inventory, not proof that an anonymous caller can reach a function through the Data API: schema USAGE and API exposure also matter and must be checked before classifying exploitability.

### Storage buckets

Both tenant-sensitive buckets are private (not public):
- customer-photos: 5 MiB maximum; JPEG, PNG, and WebP only.
- remittance-receipts: 5 MiB maximum; JPEG, PNG, and WebP only.

Preserve the existing private status and media constraints. Isolation must be enforced in object policies and by resolving each object to a center-owned customer/remittance record. Do not change bucket visibility or rewrite existing object paths as a shortcut.

No production grants, policies, buckets, functions, or data were changed during this review.


## Proposed additive tenant architecture (design only, not a migration) (2026-12-22)

This is a design proposal derived from the live schema and mobile sync audit. It is not executable SQL and has not been applied to any database.

### Ownership model

- One center has one manager/admin account. That account remains a normal Supabase Auth user and keeps its existing user ID, email, password, role, device approvals, and permissions.
- Every employee belongs to exactly one center and may be assigned a broker only from that same center. The app's business wording may call these staff/brokers, but the security model keeps the current role distinction: manager/admin versus employee, with broker assignment as a separate relationship.
- A center has an immutable UUID. Display name and other editable center details are labels, never authorization keys.
- `centers.owner_user_id` should reference the manager profile and be unique; `user_profiles.center_id` should be required after legacy backfill. Manager creation must not alter the calling manager's profile.

### Server-side data ownership

Introduce `center_id` on every center-owned table and enforce composite same-center relationships where practical. At minimum this includes profiles, user devices, device settings, financial records, broker accounts and source aliases, activity logs, daily cash openings/closings, push devices/outbox, remittance counters, and center-scoped support data. Any future app tables must be included by the RLS auto-enable and tenant-schema checklist.

For `financial_records`, preserve current `id`, `source_table`, `local_id`, `origin_device_id`, payload, and timestamps. Add a non-null `center_id` only after all legacy rows have been assigned and validated. Change uniqueness from the global `(source_table, local_id, origin_device_id)` identity to a center-aware key that includes `center_id`; preserve existing legacy uniqueness and avoid rewriting record IDs. Apply the same tenant-aware keying to broker source aliases, push outbox deduplication, and remittance counters. Broker tracking-number uniqueness should be scoped by both center and canonical broker.

### Authorization invariants

- Derive the caller's center from the authenticated `user_profiles` row on the server. Never accept a client-supplied center UUID as proof of access.
- Manager authorization means active admin AND a verified center membership. Employee authorization means active employee, approved device, center membership, and any existing module/broker constraints.
- A broker assignment, financial record, source alias, daily cash row, notification recipient, and storage-backed record must all resolve to the same center.
- Every SECURITY DEFINER routine must independently validate caller and target center, retain an explicit safe search_path, and have deliberate EXECUTE grants. Policies must be consolidated so stale permissive policies cannot OR-open access.
- Use composite foreign keys or equivalent server-side checks to prevent cross-center broker/profile/record relationships, including forwarded remittances and receipt acknowledgements.

### Legacy preservation and migration shape

1. Create one legacy center in the migration using a stable migration-owned UUID or a generated UUID captured once in the migration transaction. Do not create a new Auth user for the legacy manager.
2. Backfill the existing manager and every existing employee profile to that center. Backfill all existing broker, financial, cash, activity, device, push, outbox, counter, and support rows to the same legacy center unless a verified ownership rule proves a different center (none exists in the current single-center production model).
3. Keep current IDs, Auth identities, payloads, timestamps, device approvals, media object names, and local SQLite contents unchanged. Verify row counts, uniqueness, and all foreign/reference relationships before adding NOT NULL and tenant constraints.
4. Introduce per-center device settings while preserving the existing singleton's effective values for the legacy center. Do not reset the manager's approved devices or global limit during cutover.
5. Add center-aware policies/functions in a controlled migration sequence; remove or replace old global policies only after equivalent legacy-center access is proven. Do not leave permissive legacy policies in place beside new restrictive policies.

### New-center provisioning

Provisioning belongs in a server-side Edge Function. Verify the caller's bearer token and active manager profile, derive the caller's center from the database, and require that center to be authorized to create a new center. Create a distinct Auth user and center/profile with a new center UUID; initialize empty center settings. Because Auth Admin API and Postgres changes are not one shared transaction, make the operation idempotent with a provisioning request ID and explicit compensating cleanup/retry states. On any partial failure, do not leave a login-capable Auth user without a valid center profile. Never update, reassign, or rotate the caller's credentials.

### Client/local data boundary

The existing `hesab-ketab-rn.db` remains the legacy center database. After login, the app must fetch and verify the server profile's immutable center UUID before opening the corresponding local database. New centers receive distinct local database namespaces. Scope local credentials, profile cache, device approval, inbox, outbox, sync links, realtime subscriptions, media, and notifications to that verified center. No pending legacy outbox item may be replayed under a new center login. Do not delete or rename the legacy database until a tested, restart-safe backup and migration path exists.

### Preconditions before writing the first migration

- Finish mapping all live migration ledger entries to exact SQL sources or catalog-derived definitions, including unresolved broker-expense, receipt-read, receipt rewrite guard, service-role push grant, and read-receipt UUID matching changes.
- Confirm all current schema constraints, indexes, grants, bucket/object policies, and SECURITY DEFINER bodies against the live project.
- Rehearse the additive migration and backfill on a disposable branch copied from the live schema; validate rollback/restore and data invariants.
- Add automated cross-center denial tests for direct table access, RPCs, storage, Edge Functions, push delivery, and mobile offline/account-switch flows.

Until these gates pass, do not author or apply a production migration. This design does not authorize any production deployment.


## Live SECURITY DEFINER body review: tenant-critical RPCs (read-only, 2026-12-22)

The live function definitions were fetched from pg_catalog for the broker administration, device control, balance, pending-remittance, receipt, numbering, and push-enqueue routines. This confirms the following concrete behavior gaps beyond the earlier name/grant inventory:

- `admin_assign_employee_broker` checks only that the caller is an active global admin, that the target is an employee, and that the broker is active. It does not verify that employee and broker belong to the same center.
- `admin_link_broker_source` and `admin_register_broker_identity` use global device/local source identities and global broker rows. Their advisory lock key and lookup are not center-qualified; a new tenant-aware implementation must lock and resolve `(center_id, source_device_id, source_local_id)` and prevent a caller from relinking another center's identity.
- `admin_set_device_limit` counts all approved devices and writes the singleton setting. `admin_set_device_status` loads any target device, counts all approved devices, and applies the global limit. Both must use the caller's center and a per-center settings row while carrying forward the legacy setting and approved devices unchanged.
- `get_broker_cash_balances` and `get_broker_physical_cash_balances` select financial records and daily cash openings without a center predicate. The employee broker filter is not a center boundary; manager/admin callers receive global results.
- `get_center_cash_balance` aggregates center-level payments, exchange, remittance, expenses, and cash openings from the global financial store. Its active-profile check is not a center membership check.
- `get_pending_balance_remittances` reads pending remittance payloads globally and resolves broker aliases globally. Admins see center-payer remittances across the database; employee matching by broker UUID does not prove center ownership.
- `mark_remittance_receipt` selects a remittance by record UUID and checks sender/recipient role and broker fields, but does not require the record creator, assigned broker, and caller to share a center. It then updates the JSON payload under SECURITY DEFINER.
- `reserve_remittance_number` accepts any active global broker UUID, scans matching remittances, and increments a counter keyed only by broker UUID. The function does not require an admin/employee role, approved device, assigned broker, or center membership beyond a non-null authenticated user.
- `enqueue_remittance_push_event` inserts outbox rows with global `(source_record_id,event_type)` deduplication and calls the dispatcher with only an event ID and Content-Type. There is no signed service-to-service credential in the trigger request.

These function bodies preserve important accounting, alias, forwarding, and receipt behavior. Tenant rewrites must retain those business rules while adding center checks to every base/linked row; do not simplify the balance calculations as part of isolation.

No function definitions, grants, records, or production schema were modified. This is a catalog-only review.


## Live business-trigger body review (read-only, 2026-12-22)

The non-internal public-table trigger definitions and their trigger functions were retrieved from the live catalog. Tenant-sensitive conclusions:

- `capture_financial_record_activity()` writes an `activity_logs` row for financial-record insert/update/delete and copies actor, broker, payload and timestamps, but it does not propagate a center key. Once activity logs become center-owned, the trigger must copy the trusted `NEW/OLD.center_id` (or derive and verify it from the record) and preserve the old/new payload audit trail.
- `guard_employee_financial_record_identity()` enforces many important employee rules: assigned-broker writes, employee-owned customers/expenses, customer-ledger ownership, permitted financial tables, outgoing remittance creation, cancellation, and forwarded payment. However, its lookups validate broker UUID and employee role globally, not that the employee, canonical broker, referenced customer/remittance, creator, forwarder and target record share one center. These checks must be augmented, not replaced.
- `guard_employee_remittance_cancellation_actor()` and `guard_employee_remittance_actor_email()` bind cancellation/payment identity to the authenticated employee. Preserve those actor integrity checks and add same-center validation to the profile and target record.
- `guard_remittance_tracking_number()` locks and checks uniqueness by `(broker_uuid, lower(tracking_number))` and advances a broker-keyed counter. Keep broker-level duplicate prevention and counter monotonicity, while ensuring broker UUID is center-owned and all relevant lookups/counters are scoped to that center.
- `guard_remittance_terminal_state()` prevents paid/cancelled remittances from being reopened or switched to another terminal state. It has no direct tenant lookup, but must remain active on all center rows after migration.
- `enqueue_remittance_push_event()` is an AFTER INSERT/UPDATE trigger on financial records and currently uses global outbox dedupe and an unauthenticated event-id HTTP call. It needs trusted center propagation, center-aware idempotency, and authenticated dispatcher invocation.
- `enforce_single_employee_device()` prevents more than one approved device per employee. Its current per-user check is compatible with independent centers if user IDs remain globally unique, but any future center-scoped device setting/count logic must preserve this invariant.
- `enforce_employee_broker_before_activation()` deactivates an employee profile if no broker is assigned. It should additionally reject or deactivate cross-center broker assignments.
- `set_financial_record_updated_at()` is tenant-neutral timestamp maintenance and can remain functionally unchanged.

The trigger set also confirms activity capture occurs on DELETE, so any migration or retention policy must not accidentally lose the old-row center when writing audit history. Do not disable audit, employee guards, terminal-state protection, tracking uniqueness, or push triggers during the cutover without a tested replacement in the same transaction.

No triggers or business records were changed.


## Storage object policy and authorization-helper review (read-only, 2026-12-22)

The five live policies on `storage.objects` were retrieved with their full USING/WITH CHECK expressions. Both buckets remain private and retain the existing 5 MiB and JPEG/PNG/WebP restrictions.

### Customer photo objects

The current object key convention resolves the customer financial-record UUID from the second folder segment: `storage.foldername(objects.name)[2]`. The policies then look up a non-deleted `financial_records` row with `source_table='customers'`.

- SELECT allows any active global admin. Employee access requires the customer module helper and either a null broker UUID or the employee's assigned broker UUID.
- INSERT requires the customer module helper and additionally requires `payload.owner_user_id=auth.uid()` and exact assigned-broker equality. A customer with null broker UUID therefore can be readable under the SELECT rule but does not satisfy the employee INSERT/UPDATE rule.
- UPDATE uses the stricter owner and broker equality test in both USING and WITH CHECK.
- These differences are existing business semantics and must be consciously preserved or intentionally reconciled; a tenant migration must not accidentally make a previously valid customer photo unreadable or writable by a different employee.
- The admin branch is global today. In the new design, admin access must require the object’s canonical customer row and caller profile to have the same verified center.

### Remittance receipt objects

The SELECT and INSERT policies delegate to `private.can_access_remittance_media(text)`, passing the second folder segment as the remittance record UUID. The live SECURITY DEFINER helper:

- resolves a non-deleted `financial_records` row with `source_table='remittances'`;
- grants access to any active global admin; or
- grants employee access when the employee is active, has an approved device, has an allowed remittance/report/balance module, and matches the record through creator, canonical broker, forwarded broker, or broker source-alias references.

The helper has no center membership predicate on the profile, remittance record, canonical broker, forwarded broker, or source-alias row. All those linked entities must be proven to belong to the caller’s center. Preserve the existing forwarded-broker and alias-recipient cases; do not replace them with a simplistic direct broker equality check.

### Shared authorization helper

`private.current_user_can_access_source(text)` checks active employee status, an approved device and module permissions, but it does not verify center membership. It is used by the customer-photo policies and other app authorization paths. Tenant-aware replacement must add center membership without dropping the existing per-source module matrix.

Object path compatibility is a migration invariant: keep existing bucket IDs and object names, and authorize by joining the path’s canonical financial-record ID to its trusted center. Do not move or rename existing storage objects as a shortcut.

### Migration-source search result

A targeted GitHub code search for the remaining migration names (broker expense cash deduction, delivery/read receipt additions, receipt rewrite guard, push service-role grant, and manager read-receipt UUID matching), plus broader phrase searches, returned no indexed source matches in the connected repository search. This is not proof that the SQL never existed: the search index may not cover historical commits or the feature branch. These entries remain unresolved and must be recovered from commit/tree history or reconstructed only from verified live catalog definitions before the disposable rehearsal.

No storage policies, functions, buckets, object paths, Auth users, or financial data were changed. This review was read-only.


## Exact SQL recovery from the live migration ledger (read-only, 2026-12-22)

A significant reconciliation gap was resolved: the live `supabase_migrations.schema_migrations` table stores the original SQL statement arrays. The five previously unresolved migration names were queried by exact name and their stored SQL recovered directly from the live ledger. This is stronger evidence than filename/code search and does not require reading business rows.

Recovered entries:

1. `20261218075233 / deduct_broker_expenses_from_cash_balance`
   - The migration obtains the live definition of `public.get_broker_cash_balances()`, verifies the expected source-table filter and daily-opening-balance fragment, then adds `expenses` to the broker cash aggregation and subtracts expense amounts by broker and currency.
   - The guard checks abort if the expected function fragments are not present. Preserve these checks and the negative expense treatment when rebuilding a baseline.

2. `20261218171204 / add_remittance_delivery_and_read_receipts`
   - Defines `public.mark_remittance_receipt(uuid, boolean)` as SECURITY DEFINER with an empty search_path.
   - It records first delivery/read timestamps in the remittance JSON payload and grants EXECUTE to authenticated after revoking PUBLIC.
   - Initial recipient matching uses the employee's assigned broker against the forwarded broker (falling back to canonical broker), and the manager recipient case depends on creator role and payer/sender party type.

3. `20261218171230 / avoid_rewriting_existing_remittance_receipts`
   - Replaces the receipt marker function with a guarded update: it updates the financial record only when the resulting JSON payload differs from the existing payload.
   - This is an important no-op/idempotency behavior and must be retained.

4. `20261218171741 / grant_push_dispatch_service_role_access`
   - Grants service_role SELECT on push_devices, user_devices and user_profiles, and SELECT/UPDATE on remittance_push_outbox.
   - These grants explain the service-role dispatcher's current database access. A tenant-safe dispatcher still needs explicit center joins and recipient checks; broad service-role table grants do not establish tenant authorization.

5. `20261220085529 / fix_manager_remittance_read_receipt_uuid_matching`
   - Replaces employee recipient matching so either the forwarded broker UUID or canonical `financial_records.broker_uuid` can match the employee's assigned broker. A stale/non-empty forwarded UUID must not mask a canonical broker match.
   - The migration preserves the changed-only update guard and the manager recipient rule.

### Consequence for the migration baseline

These five SQL sources are no longer classified as missing/unresolved. They are recoverable from the live ledger even though the GitHub repository search did not return matching historical files. The SQL should be exported into a reviewed, versioned baseline/reconciliation artifact before any rehearsal. This does not resolve the other live-only migration names, nor prove that repository migrations and live SQL are identical.

The project currently has no Supabase development branches. A disposable branch would be a suitable isolated rehearsal target, but branch creation can incur hourly charges and must be cost-checked and approved before creation. Supabase documents that branches are isolated environments and that a default branch starts without production data/storage objects; migrations build the schema. Treat any branch as disposable test infrastructure, not as a copy of production business data.

No migration was applied, no branch was created, and no production data, Auth identity, storage object, or financial record was modified.


## Additional live-ledger SQL recovery: broker cash, push and receipt refinements (read-only, 2026-12-22)

The original SQL statement arrays for six further live-only migration names were recovered from `supabase_migrations.schema_migrations`:

- `20261218102041 / include_alias_assigned_broker_remittance_cash`: replaces `get_broker_physical_cash_balances()`. Its cash calculation includes incoming paid remittances attributed to `coalesce(forwarded_broker_uuid, broker_uuid)`, outgoing broker remittances, fees, customer payments, exchange entries, expenses and daily opening balances. Keep alias/forwarded-broker attribution and the existing role/module/device gate.
- `20261218162845 / fix_remittance_counter_trigger_permissions`: marks `guard_remittance_tracking_number()` SECURITY DEFINER and sets an empty search_path. Preserve this trigger execution model while reviewing direct EXECUTE grants separately.
- `20261219204154 / notify_broker_on_manager_remittance`: introduces manager/employee-aware incoming-remittance push event selection and writes to the outbox before calling the dispatcher. The SQL still calls the dispatcher using only an event ID and Content-Type header, so it is not an authenticated service-to-service design.
- `20261219205413 / replace_remittance_notifications_with_three_events`: changes the event constraint to incoming_received, incoming_paid, outgoing_paid and outgoing_cancelled; replaces trigger logic to emit incoming events on insert and outgoing terminal events on status transition. Preserve the transition semantics and idempotent outbox key.
- `20261220055206 / allow_manager_created_remittance_receipts_for_assigned_brokers`: changes receipt recipient matching to accept the forwarded broker when present, otherwise canonical broker. This intermediate rule is superseded by the later UUID matching correction, which allows either canonical or forwarded UUID to match.
- `20261220122750 / route_paid_center_remittance_push_to_creator`: adds nullable `recipient_user_id` to the outbox; replaces the push-device policy with an approved-device check and restricts manager push devices to null broker UUID; updates paid center-sent events to target the original creator where appropriate; and revokes direct EXECUTE on the trigger function from PUBLIC/anon/authenticated.

### Important policy interaction

The later migration drops and recreates `Users manage own approved broker push devices`, but the live catalog audit also found a second older permissive `Users manage own approved push devices` policy. Because permissive policies are OR-combined, the older policy can still broaden access. A tenant migration must consolidate the complete policy set, not merely copy the later policy.

### Updated reconciliation status

The live ledger now provides exact original SQL for eleven names previously treated as unresolved (five in the preceding section and six here). Remaining items still need source recovery or catalog-level comparison, including any live-only migration names not yet reconciled. A ledger statement is authoritative evidence of what the live migration history recorded, but it does not by itself prove that the current object definition still equals that historical statement after later replacements.

No SQL was executed from the recovered statement arrays. They were read as text only; no migration, grant, policy, function, record, or push setting was changed.


## Live-only migration source recovery checkpoint (2026-12-22)

Combining historical Git commit recovery with the SQL statement arrays retained by the live migration ledger, exact source material has now been located for all 17 live-only migration names identified in the earlier audit:

- Historical Git source/commit recovery: six changes covering assigned-broker receipt storage, broker physical cash, customer cash attribution, broker cash CTE correction, forwarded/original broker cash attribution, and manager outgoing-remittance push routing.
- Live migration ledger SQL recovery: eleven changes covering broker expense deduction, alias-assigned incoming remittance cash, remittance counter trigger permissions, delivery/read receipt markers, avoiding redundant receipt rewrites, service-role dispatcher grants, manager-created remittance receipt matching, manager read-receipt UUID matching, manager remittance notification routing, the three-event notification model, and paid-center push routing to the creator.

This closes the *source-location* gap for the identified live-only entries. It does not close the full migration reconciliation gate: the 31 repository filenames without exact normalized ledger-name matches still need version/content mapping, and matching names still require SQL equivalence checks. The duplicate live `allow_forwarded_remittance_payment` versions also need their distinct statements compared in sequence.

## Rehearsal environment cost and approval gate

The Supabase organization currently has no development branches. The Supabase branch cost quote for this project is **$0.01344 per hour**. Branch creation has not been performed. The user must explicitly approve this hourly cost before a disposable rehearsal branch is created. The branch should be used only for schema/migration rehearsal and synthetic test data; do not copy production business data or storage objects into it.

The live project remains read-only for this feature. No migration was applied, no branch was created, and no existing manager account, credential, device approval, local SQLite database, financial row, or storage object was changed.


## React Native account-switching and SQLite sync code review (read-only, 2026-12-22)

Reviewed `app-rn/App.tsx`, `app-rn/supabase.ts`, and `app-rn/sync-orchestrator.ts` on `feature/center-isolation`.

### Confirmed local database behavior

- `Root` mounts one fixed `SQLiteProvider databaseName="hesab-ketab-rn.db"` outside `AuthGate`. All authenticated users on this app installation therefore share the same SQLite file.
- The local outbox primary key is `(source_table, local_id)`; inbox is keyed by remote record ID; sync links are keyed by `(source_table, origin_device_id, remote_local_id)`. None carries a center/account namespace.
- Local business tables (customers, ledgers, remittances, payments, expenses, brokers, rates, etc.) share that same database.
- Sign-out clears the cached session/profile/device-approval keys and local Supabase auth session, but does not clear the SQLite database. This is valuable for preserving legacy data and queued work, and must not be changed to a destructive wipe.
- SecureStore profile/session/device-approval keys are singleton keys, and the device fingerprint key is also global to the installation, not namespaced by user or center.

### Critical cross-account outbox risk

- `AuthGate` restores whichever authenticated/cached session is active, while the same SQLite outbox remains mounted across sign-in changes.
- `syncPendingToCloud` reads pending outbox rows from the shared database and uploads them using the currently active Supabase client/session. The row identity and link lookups are not qualified by a center/account key.
- Employee-specific ownership filters reduce some cases, but the manager path processes all allowed pending rows; the outbox itself does not retain a cryptographically/server-verified owner-center identity.
- Consequently, if a second manager/center account is introduced on the same installation, pending changes left by the previous account could be retried under the newly active account. This is a concrete reason not to enable multi-center account switching before local partitioning is implemented and tested.

### Additional sync partition requirements

- Namespace the existing legacy database as the original center without renaming, deleting, clearing, or reassigning its rows.
- For a new center, use a separate SQLite file/namespace selected only after the server returns and verifies the immutable center UUID. Never accept a client-selected center UUID as authorization.
- Scope outbox, inbox, links, sync cursors, broker alias mappings, Realtime channels, backup/restore and media references to that verified center.
- Before upload, prove each pending item belongs to the current center using durable local namespace metadata plus server-side center membership; never infer ownership solely from current session or role.
- On sign-out/account change, stop timers and Realtime listeners, drain or quarantine pending work without replaying it into another center, and retain the legacy DB intact.
- SecureStore session/profile/device approval and any per-account local lock state must be keyed by immutable user/center identity. The device fingerprint can remain device-level only if server device registrations are explicitly modeled per user and center.

### Relevant implementation references

- SQLite schema and outbox: `App.tsx` around lines 834-884.
- Account/session restoration and global SecureStore keys: around 1174-1224.
- Profile/device approval caching: around 1225-1293.
- Upload filtering and identity mapping: around 1455-1577 and 1646-1810.
- Pull cursor and inbox merge: around 2053-2085 and 2316-2385.
- Shared sync timer/Realtime lifecycle: around 2395-2434.
- Sign-out leaves SQLite untouched: around 2450.
- Fixed database mount: around 2497-2500.
- Bidirectional sync deliberately runs upload and pull independently: `sync-orchestrator.ts`.

### Migration filename comparison correction

A fresh raw comparison of the current branch directory (82 SQL files) against the live migration ledger (68 entries) shows 32 repository filenames and 17 ledger names without a direct normalized filename match when only numeric prefixes and `.sql` are removed. Several of these are known historical aliases whose SQL source was recovered separately (for example, numbered legacy files, daily cash openings, broker cash functions and the live-only entries documented above). Therefore, the raw unmatched counts are not evidence that 32 files were never applied or 17 ledger entries have no source. The duplicate normalized live name `allow_forwarded_remittance_payment` remains two distinct versions and must be compared as an ordered pair. The earlier 31/16 summary used a different alias/matching pass; this raw comparison is recorded to avoid presenting either count as a definitive execution gap.

No app code, SQLite data, SecureStore values, user account, production schema or migration ledger was changed during this review.


## Test coverage and Android workflow review (read-only, 2026-12-22)

- `app-rn/package.json` exposes `typecheck` and `npm test`; the test script compiles `accounting.ts` and `sync-orchestrator.ts` and runs `tests/accounting.test.cjs`.
- The only file under `app-rn/tests` is `accounting.test.cjs`. There are currently no automated tests for AuthGate/session switching, SQLite persistence, outbox ownership, inbox merge, center separation, RLS, RPCs, storage policies, Edge Functions, or offline account switching.
- `.github/workflows/react-native-checks.yml` runs only on push/PR targeting `react-native-port`, not on `feature/center-isolation`. Do not assume this feature branch receives those checks automatically.
- `.github/workflows/rn-android-apk.yml` is manual-dispatch only and explicitly checks out `react-native-port`; it cannot validate the feature branch as currently written.
- `.github/workflows/react-native-android.yml` also targets `react-native-port` for push builds and increments app version/versionCode, commits those changes, and pushes them back before building. It has repository write permission. Do not dispatch or trigger this workflow for the center-isolation branch until the intended branch/ref and side effects are deliberately handled.
- The current build workflows run only the existing TypeScript and accounting tests; neither is a substitute for cross-center integration tests or a real-device test.

### Required new test layers before any release build

1. Unit tests for a pure account/center namespace resolver and outbox ownership classifier.
2. SQLite migration tests proving the existing `hesab-ketab-rn.db` contents, IDs, links, inbox, outbox and pending rows remain unchanged and continue to open.
3. Account-switch tests with two manager accounts on one installation: queued rows from center A must never upload under center B; separate cursors, links, caches, media and backup restore.
4. Server integration tests for two centers across all 13 app tables, composite relationships, every SECURITY DEFINER RPC, push device policies, storage objects and Edge Functions.
5. Regression tests for broker aliases/forwarding, receipt delivery/read idempotency, terminal remittance states, cash totals, tracking counters, device limits and existing manager login.
6. Build the APK from the tested feature commit only after these gates pass; then test install/upgrade and account switching on a real Android device without clearing app data.

No workflow was dispatched and no APK was built in this review.


## First additive local isolation primitives (2026-12-22)

Added `app-rn/center-isolation.ts` with pure, fail-closed helpers:
- The legacy database filename is a fixed constant: `hesab-ketab-rn.db`.
- New-center SQLite filenames are derived from a validated UUID and a matching `center:<uuid>` namespace.
- A server-returned active profile is accepted only when its `user_id` matches the current authenticated user and `center_id` is a valid UUID. This is explicitly a client-side consistency check, not authorization; the server must still derive and enforce center membership.
- Outbox classification allows unmarked legacy rows only in the legacy namespace. New-center namespaces reject unmarked legacy rows and rows marked for another center. Legacy namespace rejects center-marked rows.

Added five focused tests covering the legacy filename, profile/user mismatch, inactive/invalid profile, cross-center outbox rejection, and missing/inconsistent namespace. Updated the test TypeScript compile command to include the new helper. Updated `.github/workflows/react-native-checks.yml` so push and pull requests targeting `feature/center-isolation` are eligible for the same typecheck and test workflow.

Commits:
- `ac54978d66f4e5b5a26e4afeba24ffb296ba4fe2` — add pure namespace/outbox helpers
- `176e2751ca68712946acd8efc6c2434890f08846` — add isolation unit tests
- `6616719d9d3ea8f1abc9879a8dab2e90aef6b22f` — compile helper in test command
- `900a37d90583d59597d91c40933a58b909b7929e` — enable checks on feature branch

### Deliberate non-integration boundary

These helpers are not yet imported by `App.tsx` and do not change database mounting, login, session restoration, uploads, downloads, or sign-out. This is intentional: wiring the new namespace into the live app before the server-side center membership/profile contract exists could strand existing data or change legacy sync behavior. The feature branch's workflow trigger was added, but no workflow run result was returned during this check; therefore these tests are authored but not yet reported as executed or passing.

No SQLite file, SecureStore entry, Auth account, production Supabase object, or live migration was changed.


## Backup, restore, media and notification isolation review (read-only, 2026-12-22)

A second pass over the full current app-rn/App.tsx confirms that local center partitioning must include more than SQLite and SecureStore:

- JSON backup export serializes selected SQLite tables and can embed local media files as base64. Restore writes extracted media to shared documentDirectory paths named with a timestamp. Backup format currently has no verified center identity or account binding. A backup made in one center could therefore be imported while another account is active unless restore/export are made center-aware.
- The Java legacy DB importer copies the selected database to a temporary file and merges its records into the currently mounted SQLite database. It is an additive legacy import. It must remain available for the legacy center, but be disabled or explicitly scoped for new centers until import semantics are center-safe.
- Customer photo paths can refer to local filesystem URIs or remote objects under the shared customer-photos bucket. Remittance receipt objects use the shared remittance-receipts bucket. Server storage policies and signed-URL paths must enforce center membership; local file references and backup media manifests must also be center-scoped.
- Due-date notifications are scheduled from local records and use stable notification tags. Remittance push token registration and notification response listeners are initialized in the app. On account/center switch, scheduled notifications and listeners must be reconciled so one center's details are not surfaced while another center is active.
- PDF/Excel exports are generated into the shared cache directory. They are transient exports rather than sync state, but any persisted/shareable export must be generated from the active center database only.

### Additional release gates

1. Add a center identity and schema version to backup metadata; refuse restore when the active verified center does not match. Preserve backwards compatibility by allowing old unscoped backups only through an explicit legacy-center restore path.
2. Keep Java DB import legacy-only unless a deliberate, tested import-to-new-center workflow is designed.
3. Store media paths and manifests in a center-specific namespace; retain existing object names and private bucket settings, while server policies enforce same-center access.
4. On account/center change, cancel and reschedule center-owned due reminders, remove old Realtime/notification listeners, and validate notification payload ownership before navigation or display.
5. Ensure exports read only from the selected center DB and do not silently combine cached files or backup media from another center.

### New pure SecureStore key helper

Added getAccountScopedSecureKey(baseKey, userId, namespace) to app-rn/center-isolation.ts. It preserves legacy SecureStore key names exactly, and derives new-center keys from the validated center UUID and user ID. Added tests for legacy-key stability and cross-center/user separation. This helper is not yet wired into AuthGate; no existing SecureStore values have been renamed, copied, deleted, or modified.

### CI result correction

The GitHub Actions run associated with the preceding feature-branch workflow update was observed and later completed as cancelled during dependency installation. TypeScript and test steps were skipped. Therefore there is still no verified passing CI result for the new helper tests. Subsequent helper/test commits did not return a workflow run record in the GitHub API response checked here.

No production Supabase change, migration, SQLite mutation, SecureStore mutation, APK build, or Supabase branch creation was performed.


## Server-side center identity contract and Edge Function findings (2026-12-22)

### Existing Edge Function gap confirmed

Read-only review of create-employee, delete-employee, and update-employee-account confirms that each authenticates the caller token and then uses a service-role client to read caller/target profiles. All three currently authorize by global role=admin and active=true only. None verifies that a target employee belongs to the same center as the caller. create-employee also creates the Auth user before writing the profile and compensates by deleting the new Auth user if the profile write fails. That compensation pattern must be preserved when center_id is added. Existing manager account credentials must never be changed as part of center provisioning.

### Required authenticated center-context response

Before the mobile app chooses a non-legacy SQLite file, it needs a server response tied to the verified bearer token. Proposed response shape:

- user_id: UUID of the Auth user returned by Supabase Auth getUser(token)
- role: existing profile role
- active: existing active flag
- center_id: immutable UUID assigned by the server-side profile/membership record
- center_status: active/suspended lifecycle state
- namespace_version: integer for local namespace/schema compatibility

The endpoint must reject missing/invalid bearer tokens, missing/inactive profiles, missing center membership, and inconsistent profile/center ownership. It must not accept center_id, role, active status, or owner identity from request JSON, user_metadata, or app_metadata as authorization input. The client must compare response.user_id with the current authenticated user and validate the UUID, but database RLS and server routines remain the real security boundary. Do not infer that a legacy profile with no center_id belongs to a newly created center; legacy assignment must be an explicit, reviewed backfill preserving the current admin's user_id and all existing data.

### Proposed provisioning transaction (design only; not implemented)

1. Verify the caller JWT with Auth getUser and read the caller's active admin profile from trusted database state.
2. Resolve the caller's existing center membership; require caller to be the authorized manager of that center.
3. Validate the new manager email/password/display name. Do not accept client-selected center UUID or role.
4. Create a new Auth user using the server-side service-role client. Never update, rotate, or otherwise mutate the caller's Auth user, email, password, role, approved devices, or session.
5. In a database transaction/RPC, create exactly one new center and its manager profile/membership, with unique constraints preventing duplicate ownership and cross-center manager assignment. The new manager starts with empty center-owned business tables and fresh per-center settings.
6. If database provisioning fails after Auth user creation, delete/ban only the newly created Auth user and record a safe failure; never compensate by touching the caller.
7. Return the new manager user_id and center_id only after the database transaction succeeds. The new manager signs in independently with the credentials supplied for that new account.

Because Auth user creation and Postgres writes are not one atomic transaction, the endpoint must be idempotent or have a durable provisioning state/reconciliation mechanism. Email uniqueness remains global at the Auth layer; center ownership and business data uniqueness are center-scoped.

### Edge Function hardening required before release

- create-employee: require same-center caller/employee/broker relationship and write the caller's server-derived center_id; preserve existing Auth-create compensation.
- delete-employee: verify target employee center matches caller before deactivation, device revocation, or Auth ban. Preserve historical profile/financial references.
- update-employee-account: verify target center before any Auth email/password mutation; do not permit cross-center target changes.
- dispatch-remittance-push: do not trust event_id alone. Require authenticated service-to-service invocation or a signed, short-lived request; verify outbox event, recipient, approved device, and center match before dispatch. Preserve existing event semantics and idempotency.

### Supabase implementation boundary

This is an architecture/contract note only. No SQL was executed, no Edge Function source was changed, no migration was created or deployed, and no Supabase development branch was created. Current Supabase guidance supports forwarding the caller Authorization header to a user-context client for RLS enforcement and verifying the token with Auth getUser; service-role operations must still perform explicit authorization because they bypass RLS. References: https://supabase.com/docs/guides/functions/auth-legacy-jwt and https://supabase.com/docs/guides/database/postgres/row-level-security.


## Production schema inventory confirmation (read-only, 2026-12-22)

The live project was queried again using read-only table/migration/catalog operations. No SQL DDL/DML was executed.

### Current live state observed

- The live migration listing currently returns 68 applied migration entries. The duplicate normalized migration name `allow_forwarded_remittance_payment` appears twice with distinct versions and must remain ordered during source reconciliation.
- `public.user_profiles` has 3 rows: 1 active admin and 2 active employees. It has no `center_id` or `tenant_id` column. Its primary key is `user_id`; it references `auth.users` and `broker_accounts`.
- The current public application tables returned by the verbose inventory are: `user_profiles`, `device_access_settings`, `user_devices`, `financial_records`, `broker_accounts`, `broker_account_sources`, `support_tickets`, `activity_logs`, `daily_cash_closings`, `daily_cash_openings`, `push_devices`, `remittance_push_outbox`, and `remittance_number_counters`. None currently exposes a center_id/tenant_id column.
- `device_access_settings` remains a singleton keyed by boolean `singleton`; it cannot simply be duplicated without a compatibility migration that preserves the existing setting for the legacy center.
- `financial_records` currently has a unique index on `(source_table, local_id, origin_device_id)`. Center isolation must replace this with center-aware uniqueness only after a collision audit and a compatible dual-read/write rollout.
- `broker_account_sources` uniqueness is currently `(source_device_id, source_local_id)`; `broker_accounts` source identity is also globally unique when both source fields are non-null.
- `daily_cash_closings` uniqueness currently uses `(close_date, scope_type, broker_uuid, currency_code)`; `daily_cash_openings` uniqueness uses `(scope_type, coalesce(broker_uuid, zero_uuid), currency_code)`. Both require center-aware equivalents without changing legacy rows.
- `push_devices.expo_push_token` is globally unique, and `remittance_push_outbox` has global uniqueness on `(source_record_id,event_type)`. These constraints need an explicit cross-center policy before they are changed; push tokens may also need a global uniqueness rule to prevent one device token being claimed by multiple accounts.
- `remittance_number_counters` is keyed only by broker UUID. New center brokers will naturally have new UUIDs, but all counter RPCs/triggers still need membership validation and center-scoped idempotency.
- `user_devices` currently enforces uniqueness on `(user_id,device_fingerprint)`; preserve per-user device history and approval state when adding center context.
- Existing primary keys and financial foreign-key references must remain stable. Do not rewrite Auth user IDs, financial record IDs, broker UUIDs, origin device IDs, event IDs, timestamps, or media object paths as part of the initial center assignment.

### Migration design consequence

A safe rollout cannot be a one-step blanket addition of NOT NULL center_id columns. The live schema has existing rows, globally unique indexes, a singleton settings row, and functions/triggers that assume global scope. The rollout must be staged:

1. **Additive identity layer:** create a centers registry and add nullable center_id columns/foreign keys first; keep legacy behavior operational while no new center can yet access shared data.
2. **Explicit legacy assignment:** identify the existing active admin as the legacy center manager from trusted profile state; create exactly one legacy center and assign existing profiles and all existing center-owned rows to it in a transaction. Preserve every existing row identifier and credential. This is a production data migration and requires explicit approval.
3. **Backfill validation:** assert zero unassigned rows in every center-owned table, no cross-center foreign-key pairs, and no duplicate keys under proposed center-aware indexes.
4. **Dual-compatible routines and RLS:** update policies, SECURITY DEFINER functions, triggers, storage policies, and Edge Functions together; eliminate permissive global policies rather than layering a restrictive policy that OR-combines with them.
5. **Per-center settings and indexes:** convert singleton device settings and global uniqueness/index assumptions only after compatibility reads/writes and rollback paths are proven.
6. **Enforcement:** only after two-center integration tests and offline outbox/backup/media tests pass should center_id become NOT NULL and old global authorization paths be removed.

### Safety status

This inventory is observational only. No production rows, Auth users, policies, functions, triggers, indexes, storage objects, or migration ledger entries were changed. No Supabase branch was created. The live legacy center assignment has not been performed.


### Additional live RLS policy findings

A separate read-only `pg_policies` inspection confirmed two important policy hazards:

- `push_devices` has two permissive `ALL` policies for authenticated users. PostgreSQL combines permissive policies with OR, so the older broader policy can grant access even when the stricter broker-aware policy would deny it. Center isolation must replace/consolidate these into one complete policy set; adding another restrictive-looking permissive policy is not sufficient.
- `financial_records` policy `employees read remittances forwarded to assigned broker` is declared for role `public`, not just `authenticated`. Its predicate checks an approved device and employee broker assignment, but the role target is broader than intended. The migration review must determine whether anon has table privileges and change the policy target to `authenticated` as part of a coordinated RLS replacement, with regression tests for employee forwarded-remittance access.
- Other inspected admin policies on activity logs, broker accounts/sources, cash openings/closings, financial records, profiles, and device settings are global role-based policies today. All must be rewritten to derive center membership from trusted server-side profile state while preserving employee module, assigned-broker, approved-device, and record-state constraints.

These findings are release blockers, not a reason to apply an isolated emergency policy change: changing policies before the full replacement set is ready could lock out the existing manager or break employee workflows.


## Non-deployable SQL foundation draft (2026-12-22)

Added `supabase/drafts/center_identity_foundation.sql` on the feature branch (commit `7412a0b68cb361f93b84c08925a1982459241def`). This file is deliberately outside `supabase/migrations` so it is not picked up by ordinary migration deployment.

The draft is additive only:
- creates a center registry with a unique manager owner;
- adds nullable `user_profiles.center_id` with a NOT VALID foreign key and lookup index;
- enables RLS on the registry and denies client-role access until the full authorization design is ready;
- does not backfill or update any existing rows;
- does not modify Auth identities, credentials, roles, devices, business data, existing RLS policies, triggers, routines, storage, or indexes.

This draft has not been applied to Supabase and has not been tested by a database migration runner. It is a design artifact, not a deployable release. Before promotion, review whether the owner/profile invariant should be enforced by a deferred constraint trigger or a provisioning RPC, and test grants/schema ownership on a disposable database. A separate approved migration must later perform explicit legacy-center assignment and full RLS/routine replacement as one coordinated rollout.


## Verified tenant-key and uniqueness migration plan (read-only live catalog review, 2026-12-22)

The following live indexes were re-read from `pg_indexes`. They are migration dependencies, not candidates for blind replacement:

| Table | Current identity/unique key | Required center-aware treatment |
|---|---|---|
| `financial_records` | `(source_table, local_id, origin_device_id)` | Add trusted `center_id`; retain this key within a center; audit collisions before replacing unique index with `(center_id, source_table, local_id, origin_device_id)`. Preserve record UUIDs and JSON payloads. |
| `broker_accounts` | partial unique `(source_device_id, source_local_id)` | Add center scope to source identity uniqueness; retain rows with null source identity behavior. |
| `broker_account_sources` | unique `(source_device_id, source_local_id)` | Add center scope; validate referenced broker belongs to the same center. |
| `daily_cash_closings` | unique `(close_date, scope_type, broker_uuid, currency_code)` | Include center in uniqueness; enforce same-center broker and creator. |
| `daily_cash_openings` | unique `(scope_type, coalesce(broker_uuid, zero_uuid), currency_code)` | Include center in uniqueness; preserve null-broker normalization. |
| `remittance_number_counters` | primary key `broker_uuid` | Scope counter by center and broker; preserve existing counter values/monotonicity. |
| `remittance_push_outbox` | unique `(source_record_id, event_type)` | Include center in idempotency identity and verify source record/broker/recipient all belong to it. |
| `push_devices` | globally unique `expo_push_token` | Decide explicitly whether token transfer between centers is allowed; do not casually weaken global uniqueness. Enforce device/user/profile center consistency. |
| `user_devices` | unique `(user_id, device_fingerprint)` | Keep one fingerprint per user; require the user to belong to a center and preserve existing approvals. |
| `device_access_settings` | singleton primary key `singleton` | Replace singleton model with center-keyed settings only after copying current singleton values to the legacy center. |
| `user_profiles` | primary key `user_id` | Keep one profile per Auth identity; add center membership and same-center broker assignment enforcement. |

The current live profile schema includes `user_id`, `display_name`, `role`, `broker_id`, `active`, `assigned_broker_uuid`, `allowed_modules`, and `email`. Existing profile primary key remains user identity, not center identity.

The live financial row includes `id`, `source_table`, `local_id`, `payload`, `broker_id`, `created_by`, `updated_by`, `origin_device_id`, and `broker_uuid`. The center column must be server-trusted and must not be accepted as proof of authorization from the mobile client.

### Required migration sequence (not executed)

1. Add nullable center references to all center-owned tables without changing existing rows.
2. Create the legacy center and assign the existing admin and employees to it in one audited transaction; preserve Auth user IDs, profile roles, broker assignments, approved devices, row IDs, timestamps, and media paths.
3. Backfill each legacy-owned row to that legacy center. Validate creator, updater, broker, source, outbox, and recipient relationships before setting NOT NULL where applicable.
4. Run collision checks for each proposed composite unique key; only then add replacement indexes and remove old global uniqueness where it prevents independent centers.
5. Make broker references center-safe (prefer composite foreign keys where schema permits) so a broker UUID from one center cannot be attached to another center's employee, cash record, or remittance.
6. Convert device settings and remittance counters while preserving the legacy values.
7. Replace global RLS policies and SECURITY DEFINER routines in one coordinated release; verify both positive and negative access tests before enabling new-center creation.
8. Only after server provisioning, RLS, sync, backups, media, and notification isolation pass, enable the mobile center switch and independent-center creation UI.

### Explicit non-goals

No existing account is re-created, renamed, re-passworded, or deactivated by this plan. No old data is moved to a new center. New centers start empty. No production SQL has been run as part of this review; the only database operations were catalog reads.


### Complete public-table ownership inventory

The live public schema inventory contains 13 application tables. Center ownership must cover all of them; omitting an auxiliary table can still leak metadata or permit cross-center writes.

- `user_profiles`: membership, role, employee broker assignment, allowed modules.
- `device_access_settings`: per-center device limit; legacy singleton value must be preserved.
- `user_devices`: approved/requested device records; membership must match the profile's center.
- `financial_records`: financial/remittance snapshot store; trusted center key on every row.
- `broker_accounts`: center-owned broker identities.
- `broker_account_sources`: center-owned source-device/local-ID mappings to broker identities.
- `support_tickets`: center ownership and center-limited staff/admin visibility; support operator access, if any, must be an explicit separate role rather than a global admin shortcut.
- `activity_logs`: center ownership; preserve actor and historical event data while preventing cross-center reads.
- `daily_cash_closings` and `daily_cash_openings`: center-owned balances and same-center broker references.
- `push_devices`: center-bound user/device/token registrations; keep the global token uniqueness decision explicit.
- `remittance_push_outbox`: center-bound event, source record, broker, and recipient.
- `remittance_number_counters`: center-bound broker sequence.

The exact live table list also includes all 13 names above. Before any production migration, re-run the inventory and verify no table was added or renamed since this snapshot.


## SECURITY DEFINER routine isolation review (live definitions inspected read-only, 2026-12-22)

The following live definitions were inspected with `pg_get_functiondef`. These functions currently rely on global active-admin/profile/broker checks and must be updated as part of the same release as center-aware RLS. Because SECURITY DEFINER bypasses ordinary caller RLS, adding table policies alone is insufficient.

| Routine | Current behavior observed | Required center boundary |
|---|---|---|
| `private.is_active_admin()` / `public.is_active_admin()` | Checks only active profile and role=admin. | Require active admin profile with non-null center membership and active center; public wrapper must retain safe execute grants. |
| `admin_assign_employee_broker(uuid, uuid)` | Checks global admin, employee existence, active broker, then assigns. | Caller, employee, and broker must all share same center; preserve role and active-state semantics. |
| `admin_link_broker_source(uuid,text,text)` | Global admin and broker check; advisory lock and source mapping uniqueness are global. | Lock and lookup keys must include center; source mapping and target broker must share center; preserve conflict/idempotency behavior. |
| `admin_register_broker_identity(text,text,text)` | Registers or reactivates canonical broker by globally unique source identity. | Resolve source identity only within caller center; do not rename/reactivate a broker in another center; retain advisory-lock race protection. |
| `admin_set_device_limit(integer)` | Counts all approved devices and updates singleton settings. | Count and update only caller center; retain 1–100 validation and never change legacy limit while provisioning another center. |
| `admin_set_device_status(uuid,text)` | Global admin; checks one approved device per employee and global singleton limit. | Target device/profile and count must be same-center; preserve one-approved-device-per-employee rule and existing approvals. |
| `get_broker_cash_balances()` | Checks active profile, module, approved device and assigned broker, then aggregates global financial records. | Resolve caller center once; filter every financial record, broker, opening balance, linked remittance and profile join to that center. Keep employee broker restriction. |
| `get_broker_physical_cash_balances()` | Aggregates physical cash from shared financial records and broker/profile joins. | Apply center filter to every source and join; preserve existing accounting attribution rules. |
| `get_center_cash_balance()` | Checks active admin or balance module, then aggregates center cash globally. | Require caller membership and filter records/openings by that center; preserve employee module gate and exact accounting signs. |
| `get_pending_balance_remittances()` | Admin sees center-payer pending rows globally; employee sees assigned-broker rows globally. | Filter remittances and both broker alias lookups to caller center; retain admin/employee payer-type and assigned-broker rules. |
| `mark_remittance_receipt(uuid,boolean)` | Checks authenticated active profile and recipient relationship, but not same-center membership of caller, creator, broker or record. | Require record, creator, recipient profile and resolved broker to belong to caller center before acknowledging; preserve sender-cannot-acknowledge and delivered/read timestamps. |
| `reserve_remittance_number(uuid)` | Any authenticated user can reserve for any active broker UUID; counter and scan are global by broker UUID. | Require active profile, approved device where employee, broker in caller center, and center-scoped counter/scan; preserve monotonic counter under concurrency. |
| `enqueue_remittance_push_event()` | Trigger derives event and writes global outbox idempotency key; invokes dispatcher with event ID only. | Write trusted center_id from source record; center-aware dedupe and recipient resolution; invoke an authenticated/cryptographically authenticated dispatcher with strict event-center checks. |

### Mandatory implementation constraints

- Do not simplify or rewrite accounting CTEs while adding tenant predicates. Preserve all existing sign, currency, pending/paid, duplicate-ledger suppression, forwarding, and employee visibility rules.
- For each SECURITY DEFINER function, keep an empty/fixed `search_path`, schema-qualify object references, explicitly verify `auth.uid()`, active profile, center membership, and any required approved device/module.
- Keep internal privileged helpers in a non-exposed schema and explicitly revoke default PUBLIC execute where appropriate. Public RPCs must have deliberate grants to authenticated only.
- For updates, validate both the old row's center and the new row's center; never accept a caller-supplied center UUID as authorization.
- Trigger functions must use the trusted center_id already stored on the financial record, and must reject missing/mismatched center identity after the backfill phase.
- Preserve all existing business rules, error/rollback behavior, notification event semantics, and accounting outputs. Add regression tests for legacy center and two isolated centers.
- The existing `dispatch-remittance-push` Edge Function is a separate server-side work item: its current event-id-only unauthenticated invocation must be replaced with a verifiable internal invocation and center-consistent event/device/profile selection.

No routine was changed. This section is an implementation specification based on live function definitions, not executable SQL. Production remains untouched.


## Live push dispatcher source review (2026-12-22)

The deployed `dispatch-remittance-push` function was read from the project (active version 7, `verify_jwt=false`). Its current HTTP contract accepts only an `event_id` UUID. It creates a service-role client and selects the outbox event, push devices, profiles, and approved devices without any center predicate. CORS allows any origin and the request has no caller authentication or internal signature check.

This confirms a critical cross-center notification risk. The replacement must:
- require an authenticated internal invocation (for example, a server-held shared secret/HMAC or a signed short-lived internal token); never trust an event UUID alone;
- load the event and derive center identity from its persisted trusted `center_id`;
- require the source financial record, broker, recipient profile, push device, and approved device record to match that same center;
- retain existing active-role checks (admin for manager-paid events; employee assigned to the event broker for broker events);
- preserve idempotency and race-safe `sent_at` updates, Expo batching, ticket results, and duplicate-event behavior;
- avoid exposing secrets in mobile code, logs, CORS responses, or function errors.

The database trigger currently calls the dispatcher with only `event_id`; both trigger invocation and Edge Function authentication must change together. Until then, do not enable cross-center push delivery or create centers.

No Edge Function was changed or deployed. This is a read-only source inspection.


## React Native auth / SQLite integration review (feature branch source inspection, 2026-12-22)

The current app structure has a hard dependency that prevents safely switching databases by changing only the SQLite filename:

- `Root` mounts one fixed `SQLiteProvider databaseName="hesab-ketab-rn.db"`.
- That provider currently wraps `SecurityGate`, `AuthGate`, and `AppShell`.
- `AuthGate` calls `useSQLiteContext()` immediately and performs profile loading, device checks, sync, outbox counting, broker identity reconciliation, and sign-out push cleanup.
- Auth profile queries currently select `display_name, role, active, broker_id, assigned_broker_uuid, allowed_modules`; they do not request or validate `center_id`.
- The offline profile cache uses one global `CACHED_PROFILE_KEY`; the session and device approval caches are also global keys. The legacy device fingerprint key is shared.
- The Realtime channel watches all `financial_records` changes and currently has no center filter.
- Both background and manual sync call the shared SQLite outbox upload path.

### Safe client integration design (blocked on server membership contract)

1. Split authentication/bootstrap from the SQLite-bound gate. A small outer auth bootstrap must restore the existing session and fetch a server-verified center context before mounting any business database provider. It must not call `useSQLiteContext()`.
2. The bootstrap response must explicitly identify either the immutable legacy center or a new center UUID, tied to the authenticated `auth.uid()`, with active membership. A missing `center_id` must not be guessed to mean legacy for arbitrary users. Until the server contract exists, keep the current app path unchanged.
3. Mount a keyed `SQLiteProvider` only after the verified namespace is available. For the existing manager/legacy center, use the exact filename `hesab-ketab-rn.db`; do not rename, copy, clear, or reinitialize that file. A new center gets its own UUID-derived filename.
4. Pass the same verified namespace to the database-bound AuthGate and all sync/backup/media/realtime services. Reject a mismatch before any outbox upload. Legacy rows with no center marker remain legacy-only.
5. Preserve legacy SecureStore key strings exactly. New-center cached profiles, device approvals, device fingerprints, and other account-specific values need namespaced keys. Keep the existing global auth session handling only where it is intentionally user-session scoped; never use a cached profile alone to authorize a center.
6. Scope Realtime subscriptions and server pull cursors to center identity. Realtime is only a wake-up signal; the server query must still enforce center membership.
7. Scope push-token registration/deactivation, notification listeners, backup metadata, restore validation, media paths, and export cache to the same verified namespace.
8. On sign-out, stop listeners and timers and clear only the signed-in account's scoped caches. Do not delete SQLite files, outbox rows, backup files, or the existing legacy device key.
9. Add migration-era compatibility tests: current legacy manager on the existing filename; new manager on a fresh filename; missing membership rejected; switching users never uploads the previous center's pending outbox; app restart preserves both databases.

### Explicit blockers before App.tsx integration

- The live server schema does not yet expose a center membership field/verified bootstrap RPC.
- Legacy center backfill and new-center provisioning are not deployed.
- Existing RLS, SECURITY DEFINER routines, Edge Functions, storage policies, backup format, and dispatcher still lack center enforcement.
- A client-only center UUID check cannot establish authorization.

Therefore the existing `App.tsx` and fixed legacy provider were intentionally left unchanged in this pass. Integrating the local helper before the server contract would either break the current manager's profile query or create an unsafe fallback for accounts without membership. No SQLite data was read, migrated, renamed, or deleted by this source review.
