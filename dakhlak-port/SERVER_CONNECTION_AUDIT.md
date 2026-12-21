# Dakhlak → HesabKetab: server connection audit

Date: 2026-12-21
Branch: `dakhlak-conversion`

## Scope checked
- `app-rn/supabase.ts`
- `app-rn/.env.example`
- `app-rn/App.tsx` (full source text, 611,898 characters)
- `app-rn/app.json`
- `app-rn/package.json`
- `dakhlak-port/REVERSE_ENGINEERING_NOTES.md`

## Findings
1. The React Native app's Supabase client is configured for the existing HesabKetab project:
   `https://ffciifhgodnhhnuokzdt.supabase.co`.
2. The publishable key is a public-client key (not a service-role key). The app uses Expo SecureStore for persisted auth sessions.
3. `app-rn/.env.example` points to the same HesabKetab project and documents use of a publishable/anon key only.
4. A full text scan of `app-rn/App.tsx` found no Dakhlak hostname, `api.dakhlak` host, or embedded HTTP(S) API endpoint. The only literal HTTP URLs were document-format XML namespace identifiers.
5. The APK assessment indicates the supplied Dakhlak application is compiled Flutter/Dart code. Its route strings and service references are not source code and do not establish that the old service can be safely disabled or repointed.

## Conclusion (strictly within checked scope)
- The checked React Native source has no detected direct connection to a Dakhlak server.
- Its configured backend is the existing HesabKetab Supabase project.
- This does **not** yet prove every future Dakhlak-derived screen/data adapter is clean: the conversion implementation has not yet been built, and the compiled APK cannot be exhaustively audited like its original source.
- No Supabase schema, data, authentication policy, Edge Function, or production setting was changed.
- No APK was built.

## Required acceptance checks before release
- Keep all Dakhlak API base URLs, API keys, auth hosts, and backup endpoints out of the converted app.
- Centralize all remote access in the HesabKetab Supabase client/data adapter.
- Verify auth, roles, broker assignment, RLS, financial-record sync, and offline queue against the existing HesabKetab contract.
- Search the complete converted source and packaged APK for old Dakhlak domains/hosts before release.
- Run static checks and test manager and employee/broker flows; do not treat a source scan alone as proof of runtime behavior.
