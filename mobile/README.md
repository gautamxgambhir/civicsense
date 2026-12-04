# CivicSense for Android

The native Android client for CivicSense. It is a React Native app built with Expo
(SDK 58), Expo Router and TypeScript. It talks to the same backend as the website:
the same Supabase database, row-level security, AI services and routing rules.

## What it does

| Area | On Android |
|---|---|
| Home | The community feed, as on the website: sort tabs, category filters, pull to refresh, endless scroll. "Near you" uses the phone's location only when you pick it. |
| Explore | Every public report on a map. Pins group as you zoom out, there are category and status filters, and you can jump to your own location. |
| Report | A four-step flow that starts with the camera: Photos, Place, Details, Review. GPS with a draggable pin, place search, AI "Refine" and the report assistant, a duplicate check, the routing preview, then submit. |
| Issue | Photos stay blurred until you choose to see them. The issue screen shows the status rail, the authority hand-off (copy the complaint, open the official channel, save the reference number) and "Is it fixed?" verification. It also has reporter updates, escalation, a timeline and comments. |
| Activity | Updates on reports you made or follow, with an unread badge on the tab. |
| Profile | Your reports with status filters, saved and followed lists, settings (theme, profile) and sign-out. |

Reliability features:

- **Photo prep and upload.** Photos are resized and re-encoded on the phone (which removes EXIF and GPS data), then upload in the background with progress and retry.
- **Drafts survive anything.** The draft you are writing, including its photos, is saved on the phone as you type, so a closed app or a dropped connection never loses it.
- **Safe to retry.** Submitting sends an idempotency key, so pressing Submit again after a dropped connection can never create a second report.
- **Works where Supabase is blocked.** Supabase is reached through the website's `/supabase-proxy`, so the app works on Indian networks that block `*.supabase.co`, just like the website.
- **No secrets in the app.** AI keys never leave the server. The app only carries the public Supabase anon key.

## How it shares code with the website

The app imports the website's domain code straight from `../web/lib`, with the same `@/lib/...` paths, so both clients always agree:

- types (`@/lib/types`)
- Zod schemas and limits (`@/lib/validation/report`)
- status, severity and hand-off rules and labels (`@/lib/domain/*`)
- AI output schemas (`@/lib/ai/schemas`)
- formatting helpers (`@/lib/format-core`)

`metro.config.js` and `tsconfig.json` set this up. The app's own code uses `~/...`.

The app calls the website's API for everything that needs server logic: AI intake and refine, report submission, comments, escalation, routing preview and geocoding. It sends the user's Supabase token as `Authorization: Bearer`, and the website checks it with Supabase Auth exactly as it checks a browser's session cookie (`web/lib/supabase/server.ts`).

## Set up

You need:

- Node 20 or newer
- JDK 17
- the Android SDK (platform 37, build-tools 37, NDK 27.1.12297006). Android Studio installs these, or use the command-line tools.

```bash
cd mobile
cp .env.example .env        # then fill in EXPO_PUBLIC_SUPABASE_ANON_KEY (the same public key as the website)
npm install
```

`.env` holds public values only. See `.env.example` for each one.

## Build an APK (no Expo account needed)

```bash
npx expo prebuild -p android --clean      # generates android/ from app.json (never edit android/ by hand)
cd android
./gradlew assembleRelease -PreactNativeArchitectures=arm64-v8a,armeabi-v7a,x86_64
# -> android/app/build/outputs/apk/release/app-release.apk
./gradlew bundleRelease                    # Play Store bundle -> app/build/outputs/bundle/release/app-release.aab
```

On Windows:

- Set `JAVA_HOME` to the JDK 17 folder and `ANDROID_HOME` to the SDK folder first.
- Native modules build with the SDK's CMake 3.31.6. `plugins/withShortNativePaths.js` sets this, and Gradle downloads it if it is missing. Its Ninja handles paths longer than 260 characters, which the deep `node_modules` paths need. Windows long paths must be on (`LongPathsEnabled=1`, the default on recent Windows).
- Do not install the SDK under `%LOCALAPPDATA%` from a packaged app's terminal. Those writes can be redirected into the app's private storage.

A phone-only APK is much smaller. `-PreactNativeArchitectures=arm64-v8a` covers nearly every current phone, at about 55 MB.

**Release signing** uses the upload key in `mobile/credentials/`:

- `civicsense-upload.keystore` is the key.
- `keystore.properties` holds its passwords.
- The folder is gitignored, and `plugins/withReleaseSigning.js` wires it into the build.

Without that folder, release builds are signed with the debug key. **Back up `credentials/`.** Without that key you cannot publish updates to the same Play Store listing.

To build in the cloud instead, run `npx eas-cli@latest build -p android --profile preview` (APK) or `--profile production` (AAB). This needs an Expo account.

## Run during development

```bash
npx expo run:android      # builds a debug app onto a connected phone or emulator and starts Metro
npx tsc --noEmit          # type-check (includes the shared web code)
```

## Google sign-in

Google sign-in uses Supabase OAuth with PKCE, in a Chrome Custom Tab:

1. Supabase redirects to `https://<site>/auth/callback?app=android`.
2. The website hands the one-time code back to the app at `civicsense://auth/callback`.
3. The app finishes the exchange with its own PKCE verifier.

Google sign-in therefore works only once the website version with that route is deployed. Set `EXPO_PUBLIC_GOOGLE_AUTH_ENABLED=false` to hide the button.

## Permissions

The app asks for:

- **Camera:** to photograph an issue.
- **Location while in use:** to place a report and sort by distance.

It also needs Internet access. Background location, microphone, video and audio media, overlay and storage-write permissions are blocked in `app.json`. Each permission is requested when it is first needed, and the app keeps working if it is refused: you can pick photos from the gallery, or search for a place and set the pin on the map.
