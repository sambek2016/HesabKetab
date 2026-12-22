# Offline cash date guards — CI verified (2026-12-22)

- The offline daily cash closing query now selects only the latest opening count whose `record_date` is on or before the selected closing date. Historical closing rows likewise use an opening count no later than that closing row's date.
- The current offline center-cash estimate now excludes future-dated opening counts and future-dated local cash movements. Its opening baseline is constrained to `record_date <= today`, and its movement sum is constrained to dates on/after that baseline and on/before today.
- Updated regression expectations and coverage for date-aware historical openings and exclusion of future-dated records.
- Branch head under validation: `543034f0107fc33ce03b668acb4364ed030242d4`.
- GitHub Actions run `51038804215` completed successfully for that head. Dependency installation, TypeScript check, and accounting tests all passed.
- This is automated source validation only. It does not verify physical Android behavior, airplane-mode operation, real cash settlement, or full Dakhlak parity. No APK was built; no Supabase/server/production resources were changed.
