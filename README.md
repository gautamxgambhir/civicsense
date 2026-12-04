# CivicSense

**Live:** https://civicsense-india.vercel.app

**From reporting a problem to making it visible.** CivicSense is a community civic-issue platform for India. A citizen reports a problem with photos and a map pin. CivicSense structures the report with AI, works out which civic body is responsible, hands the complaint to that body's real channel, and keeps a public timeline until the reporter confirms the fix.

## Problem

Civic problems are easy to see and hard to get fixed. Citizens often don't know which body is responsible. Every corporation, water board and police department has its own portal or helpline. The same pothole gets reported many times, separately, and neighbours can't see how many people are affected or what has happened since. Official grievance systems handle individual complaints well. CivicSense adds the public, community-facing layer around them. It does not replace them.

## Features

- **Reporting:** up to several photos (re-encoded on the device, so GPS/EXIF data is stripped), map pin or place search, landmark, category, severity.
- **AI assistance (Gemini):** suggests category, severity and title, structures the description, describes the photo, asks for missing details, checks for spam, and re-ranks possible duplicates. Every suggestion is optional and can be edited, and every call is audited. The app works without AI.
- **Duplicate detection:** geographic plus text similarity. Possible duplicates are shown before submitting and never merged automatically.
- **Authority routing:** a registry of 16 bodies and 64 departments (BMC, MCD, DJB, GBA, BWSSB, GHMC, NHAI, the traffic police of several cities, CPGRAMS fallback…) matched on geocoded city/state and category.
- **Honest hand-off:** prepared complaint text, official link and helpline. The citizen records the reference number they get, and the status says exactly what is known (awaiting submission / reference recorded, unverified / confirmed / synced).
- **Tracking:** status timeline, updates the reporter records from the official channel (labelled as such), and a CPGRAMS escalation hand-off once the expected date has passed.
- **Community:** feed (latest, near you, most supported, trending), support, follow, save, comments, flags, profile pages, notifications.
- **Privacy:** evidence photos stay blurred in the feed (only a ~24 px preview is loaded) until the viewer taps to reveal. Photos are served through short-lived signed URLs, and anonymous reports are supported.
- **Map:** report markers on OpenStreetMap, filters, clustering at low zoom.
- **Moderation:** admin console with a flag queue, held content and role management.
- Light and dark themes, responsive (checked at 390 px and 1440 px), WCAG 2 A/AA checked with axe.

There is **no authority-side login or dashboard.** Authorities are reached through their own official channels.

## Tech stack

Next.js 14 (App Router, React 18, TypeScript), Tailwind CSS, Supabase (Postgres, Auth, Storage), Google Gemini REST API, OpenStreetMap (Leaflet tiles, Nominatim geocoding), zod, Vitest.

Android: React Native with Expo SDK 58 and Expo Router (TypeScript), MapLibre for maps, TanStack Query. See [Android app](#android-app).

## Architecture

```
Browser (Next.js pages)  ──reads under RLS──▶  Supabase (Postgres + Auth + Storage)
        │                                              ▲
        ▼                                              │ service role, after validation
Next.js API routes ── reports, AI intake, geocoding, routing, submissions, cron
        ├─▶ Gemini (model fallback chain, JSON schema, audited)
        ├─▶ Nominatim (reverse geocode → city / district / state, cached)
        └─▶ AuthorityRouter → registry tables → adapter (web_portal | phone | email | mobile_app | open311)
```

Roles, ownership, status transitions, counters, rate limits and notifications are enforced in Postgres (RLS, SECURITY DEFINER RPCs, triggers), not just in the UI.

| Path | What |
|---|---|
| `supabase/migrations/` | Schema, RLS, RPCs, storage policies, reference data |
| `supabase/apply_all_migrations.sql` | All migrations in one file for the SQL editor |
| `supabase/tests/` | Local Postgres harness + RLS / attack / lifecycle tests |
| `web/` | The Next.js app (`lib/authority`, `lib/ai`, `lib/server`, `components`, `app`) |
| `web/tests/` | Unit tests (+ opt-in live Gemini tests) |
| `mobile/` | The Android app (Expo). Shares `web/lib` types, schemas and rules; see `mobile/README.md` |
| `docs/` | Hackathon deck and real screenshots |
| `TESTING_REPORT.md` | What was tested and the results |
| `legacy/` | Archived prototype and removed authority desk. Not built |

## Run locally

Requirements: Node 18+, a Supabase project.

```bash
# 1. Database: in the Supabase SQL editor run supabase/apply_all_migrations.sql
#    (or: supabase db push)
# 2. App
cd web
cp .env.example .env.local      # fill in values (below)
npm install
npm run dev                     # http://localhost:3000
```

**Demo data (optional, for presentations):** load `supabase/seed/demo_seed.sql`, then `supabase/seed/demo_seed_more.sql`. Together they add 72 fictional citizens and 67 fictional reports across 29 cities: Delhi NCR, Punjab, Chandigarh, Haryana, Uttar Pradesh, Maharashtra, Gujarat, Rajasthan, West Bengal and the South. Each report comes with supports, comments and timelines, and there is one escalation. The people, reports, comments and reference numbers are made up. The places and civic bodies are real. Cities with no civic body in the registry route to CPGRAMS, as the app would. Demo accounts use `@demo.civicsense.test` and cannot sign in.

Then run `node supabase/seed/demo-photos/attach.js` to attach real, freely licensed road photos to six reports (credits in `supabase/seed/demo-photos/CREDITS.md`). To remove everything, run `node supabase/seed/demo-photos/attach.js remove` and then `supabase/seed/demo_cleanup.sql`.

**First admin:** sign up, then run this in the SQL editor:
`update public.profiles set role = 'admin' where username = '<you>';`

## Environment variables

See `web/.env.example`. Only `NEXT_PUBLIC_*` values reach the browser.

| Variable | Required | Purpose |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | yes | Supabase project |
| `SUPABASE_SERVICE_ROLE_KEY` | yes | Server only: report creation, AI audit, submission records |
| `NEXT_PUBLIC_APP_URL` | yes | Used for auth redirects |
| `NEXT_PUBLIC_GOOGLE_AUTH_ENABLED` | no | Shows "Continue with Google" |
| `GEMINI_API_KEY`, `GEMINI_MODELS`, `AI_TIMEOUT_MS` | no | AI assistance; without a key it is simply off |
| `NOMINATIM_URL` | no | Geocoding endpoint (use your own for volume) |
| `CRON_SECRET` | for cron | Bearer token for `/api/cron/*` |
| `NEXT_PUBLIC_SUPABASE_PROXY`, `SUPABASE_DNS_OVER_HTTPS` | no | For networks that block `*.supabase.co` (common in India): browser traffic goes through `/supabase-proxy`, and the server resolves Supabase over DoH. Realtime is not proxied, so notifications poll instead |
| `NEXT_PUBLIC_MAP_TILE_URL`, `…_ATTRIBUTION`, `…_DARK` | no | Map tile provider (default: OSM) |

## Android app

`mobile/` is a native Android client for citizens. It is not a WebView. It has:

- the feed
- a map of reports
- camera-first reporting with GPS, AI assistance and a duplicate check
- issue tracking with the authority hand-off and fix verification
- comments, activity and profile

It uses the same Supabase project and the website's API. It sends the user's token as `Authorization: Bearer`, and the API accepts that alongside the browser's session cookie. Submits carry an idempotency key (`reports.client_request_id`), so retrying after a dropped connection never creates a duplicate report. Supabase traffic goes through the site's `/supabase-proxy`, as in the browser.

Build an APK without an Expo account:

```bash
cd mobile && npm install && cp .env.example .env   # add the public anon key
npx expo prebuild -p android --clean
cd android && ./gradlew assembleRelease            # needs JDK 17 and the Android SDK
```

Everything else is in `mobile/README.md`, including signing, Google sign-in and Play Store bundles.

## Supabase setup

1. Run the migrations (above). They create tables, RLS, RPCs, triggers, the private `report-media` storage bucket and its policies, and the category and authority reference data.
2. **Auth → URL configuration:** set Site URL to your app origin and add `http://localhost:3000/auth/callback` (and your production `/auth/callback`) to Redirect URLs.
3. **Email templates** (recommended on blocked networks, so links go through the app): confirm signup → `{{ .SiteURL }}/auth/callback?token_hash={{ .TokenHash }}&type=email`, reset password → `{{ .SiteURL }}/auth/callback?token_hash={{ .TokenHash }}&type=recovery`.
4. Recommended: turn on **leaked password protection** (Auth → Passwords).

## Google OAuth setup

1. Google Cloud Console → APIs & Services → Credentials → **OAuth client ID (Web application)**.
   Authorised redirect URI: `https://<project-ref>.supabase.co/auth/v1/callback`.
2. Supabase → Auth → Providers → **Google**: enable it and paste the client ID and secret.
3. Make sure your app's `/auth/callback` URL is in Supabase's Redirect URLs (see above).
4. Set `NEXT_PUBLIC_GOOGLE_AUTH_ENABLED=true` and restart.
5. Android: no extra setup. The app asks Supabase to return to `/auth/callback?app=android`, and that route hands the code back to the app (`civicsense://auth/callback`), which finishes the PKCE exchange.

Flow: `/login` → Google → Supabase callback → `/auth/callback` (code exchange, profile created by trigger) → the original page. If the provider returns an error, the user goes back to `/login` with a readable message. Note: the Google step redirects the browser to `*.supabase.co` directly, so on networks that block that domain the user needs working DNS (for example a DoH-enabled browser) for Google sign-in. Email sign-in works through the proxy.

## AI configuration

Set `GEMINI_API_KEY`. `GEMINI_MODELS` is a comma-separated fallback chain. Overloaded or unavailable models fall through to the next, each model gets its own share of `AI_TIMEOUT_MS`, and quick tasks try the lite model first. Responses are validated against a schema. Invalid or missing output is discarded, never shown as fact. Every call is recorded in `report_ai_analyses` (task, model, latency, outcome).

## Authority integration

No Indian civic body in the registry currently offers a public complaint-filing API, so CivicSense **never claims a submission it did not make.**

- `web_portal` / `phone` / `email` / `mobile_app` adapters → `awaiting_user_submission`. The citizen gets the prepared complaint and official link/helpline, then records the reference they receive (stored as unverified).
- `open311` (GeoReport v2) is a working direct adapter, tested against a mocked server. To enable it for a body, insert an `authority_integrations` row with `adapter_key = 'open311'`, `api_endpoint`, `credential_env` (the *name* of the env var holding the key) and `config.service_codes`. `/api/cron/sync-submissions` then syncs status.
- Registry contact details are marked unverified (`contact_verified_at` NULL) until an operator checks them.
- `/api/cron/cleanup-uploads` removes photos uploaded but never attached to a report.

## Usage flow

1. Sign up or sign in (email or Google).
2. **New report:** add photos → place the pin or search → describe → review AI suggestions and any duplicates → see which authority it goes to → submit.
3. On the report page, copy the prepared complaint, file it on the official channel, and record the reference number.
4. Record official updates as they come. If the report is overdue, escalate to CPGRAMS.
5. Others support, follow and comment. Once it's fixed, the reporter verifies the fix (or disputes it).

## Testing

```bash
cd web
npm test                                          # 40 unit tests
LIVE_AI=1 npx vitest run tests/live-ai.test.ts    # real Gemini calls (needs a key)
PGPORT=54329 npm run test:db                      # migrations + 73 assertions + 37 attack checks on a local Postgres
npx tsc --noEmit && npx next build
```

Results and manual end-to-end checks are in [TESTING_REPORT.md](TESTING_REPORT.md).

## Limitations

- No direct government API integration is live yet. Hand-offs go through the official portal or helpline, and the citizen files them.
- Registry contact details have not been independently verified.
- Realtime is not used through the proxy (polling instead).
- Google sign-in completion and password-reset email delivery were not tested end-to-end (see the testing report).
- Default OSM tiles and the public Nominatim service are for light use only. Use keyed or self-hosted providers in production.
