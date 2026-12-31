# FaceBreak (React Native / Expo)

The React Native and Expo rewrite of the FaceBreak Android app. This repository holds the test and CI
foundation (feature `001-test-ci-foundation`), the verify gate every later feature is judged by, and
the live camera screen (feature `002-live-camera-classification`): the camera preview with a face box
and the apparent-age result, worked out on the device), and all eleven classifiers (feature
`003-all-classifiers`): Ancestry, Age, Character, Character Flaws, Emotions, Eye Color, Face Shape,
Gender, Hair Color, Hair Style and Physical Features, with the native app's result wording in English
and Spanish, premium marking, the entertainment framing and the saved choice, and the still screen
(feature `004-still-image-analysis`): a photo from the gallery or the camera, classified on the device,
with pinch-zoom and pan to pick the face. Specs, plans and tasks live in [`specs/`](specs/); the rules are in the
[constitution](.specify/memory/constitution.md).

## Layout

| Path | What it is |
|------|------------|
| `app/` | expo-router routes: the live camera screen, the still screen (`app/still.tsx`) and the golden runner route |
| `src/` | app code: adapters (camera, TFLite, face detection, launch arguments), UI (`src/ui/live/`, `src/ui/still/`), and `src/testing/` (test-only code, stubbed out of production builds) |
| `modules/face-detector/` | local Expo module: ML Kit face detection on live RGBA frames (Kotlin and Swift) |
| `modules/still-image/` | local Expo module: decodes, orients and downscales a still photo into a working copy and renders a viewport of it to RGBA (Kotlin and Swift) |
| `packages/core/` | `@facebreak/core`, the platform-free TypeScript core (no React Native, Expo or Node imports) |
| `scripts/` | Node 24 tooling run directly from TypeScript: the verify harness, asset and fixture tools, golden recording, CI helpers |
| `tests/` | repository tests (`tests/repo/`) and the golden input-parity tests (`tests/golden/`) |
| `e2e/flows/` | Maestro flows |
| `docs/` | [roadmap](docs/ROADMAP.md), [decision log](docs/DECISIONS.md), [review index](docs/reviews/README.md) and [release checklist](docs/release-checklist.md) |
| `golden/` | committed golden files: model lock, fixture manifest, reference outputs |
| `fixtures/synthetic/` | committed synthetic fixtures (no people) for the fake camera |
| `tools/golden-recorder/` | the native instrumentation test that records the golden references |

## Setup

Requirements: Node 24 (`.nvmrc`). For device checks: the Android SDK and Android Studio's JBR (or
Java 17), an emulator or device (set `FACEBREAK_AVD` to an AVD name to have it booted), and
[Maestro 2.12.1](https://docs.maestro.dev/getting-started/installing-maestro). iOS checks need macOS
with Xcode; on other hosts they are reported as `not-run (iOS unavailable on this host)`.

```text
npm ci                  # installs, sets this repository's core.hooksPath to .githooks, writes the asset maps
npm run assets:fetch    # models -> assets/models/, fixture images -> fixtures/private/ (checksum-verified)
```

`assets:fetch` needs read access to the private repository `tombarreras/faces-ml-models`: locally
through `gh auth login`, in CI through the `FACEBREAK_ASSETS_TOKEN` secret. Models and fixture images
are never committed here.

## Verify: what "done" means

```text
npm run verify:fast                          # static checks, unit tests, release guard, secrets, golden preflight
npm run verify                               # everything, including builds, on-device golden tests and Maestro flows
npm run verify -- --only <id>[,<id>...]      # selected checks (never counts as done)
npm run verify -- --platform android|ios     # limit device checks to one platform
npm run verify -- --job <ci-job>             # the checks one CI job runs (static, android-build, android, android-16kb, ios)
```

The checks, statuses, output and exit codes are defined in
[contracts/verify-cli.md](specs/001-test-ci-foundation/contracts/verify-cli.md). Every run writes
`artifacts/verify/summary.json` and one log per check under `artifacts/verify/`. A check is never
reported as `pass` unless it ran and passed; golden checks fail, never skip, when models or fixtures
are missing. `--only`, `--job` and fast mode print `NOT A COMPLETION GATE`.

To add a check, see [scripts/verify/README.md](scripts/verify/README.md): one definition and one
runner, and it runs in its CI job. Test-only code under `src/testing/` must be registered with the
release guard: see [scripts/verify/release-guard/README.md](scripts/verify/release-guard/README.md).
Android native libraries are checked for 16 KB pages by `native-16kb` (after `build-android`), and
flows tagged `16kb` also run on a 16 KB-page emulator in the CI job `android-16kb`. Android runs every
flow; `e2e-ios` runs only the few tagged `ios`, because the macOS runners are slow (010 research A-52).
`permissions-android` (after `build-android`, from `aapt2 dump xmltree` of the test APK's manifest)
and `permissions-ios` (after `build-ios`, from the simulator build's `Info.plist`) fail when the app
asks for a photo-library, media or microphone permission (004 SC-006): Gallery uses the system picker
and Take Picture uses the system camera, so the app needs neither. `golden-still-android` and
`golden-still-ios` run the still screen's `prepareImage` on the eight EXIF orientations on the device
and compare each working copy with the upright decode (004 SC-005). `golden-share-android` and
`golden-share-ios` compare the composed share images with recorded references (005, see Share below).

A change is done when **both** hold:

1. `npm run verify` (full) prints `RESULT: PASS` locally (iOS rows may be `not-run` on Windows and Linux);
2. the CI `gate` check is green on the pull request. On a draft pull request `gate` covers Android
   only and says `iOS pending: mark ready for review`; mark the PR ready so the iOS job runs.

Only the maintainer merges. Pushes to `main` are rejected by the pre-push hook and by the agent
permission rules in `.claude/settings.json`.

## Golden outputs

Golden tests check every shipped model inside the test build against reference outputs recorded
from the native Android app (top label exact, every score within ±0.02; pipeline level top label).
Formats: [contracts/golden-formats.md](specs/001-test-ci-foundation/contracts/golden-formats.md).

### Regenerating the references (FR-011)

Needs a local checkout of the native `facebreak` project with its models, the Android SDK, and a
running emulator or device.

```text
npm run assets:fetch                                         # the fixtures to record
npm run golden:record -- --native <path to facebreak> [--device <adb serial>]
git diff golden/                                             # review every changed score
```

`golden:record` copies `tools/golden-recorder/GoldenReferenceRecorderTest.kt` into the native
project, runs it there, writes `golden/references/<level>/<Model>.json` and the `sha256` fields of
`golden/models.lock.json`, removes the copied file and prints `git diff --stat golden/`.

Record the default set on an arm64 phone. CI runs on an x86_64 emulator, whose ML Kit face crops
differ, so it also has an x86_64 set of pipeline references (`golden/references/x86_64/`; research
A-49). To record it, temporarily add `x86_64` to the native app's `ndk.abiFilters` (do not commit
that), start an x86_64 emulator, and run
`npm run golden:record -- --native <path to facebreak> --device <emulator serial> --set x86_64`.
It writes only the x86_64 pipeline files and leaves the lock alone.

iOS has no native app to record from, so its pipeline references (`golden/references/ios/`;
research A-50) come from this app's own iOS CI run. Download the run's `verify-ios` artifact
(`gh run download <run id> -n verify-ios -D <dir>`) and run
`npm run golden:record-ios -- --results <dir>/golden/ios/results.json --device "<simulator (iOS version)>"`.

Without an arm64 phone or a local x86_64 emulator, CI records the default (arm64) or x86_64 set:
`gh workflow run record-references.yml -f set=x86_64` (or `-f set=arm64`), then
`gh run download <run id> -n references-x86_64` and copy the JSON files into `golden/references/`.
The workflow checks the native app out read-only and uploads only reference JSON (009 R-7).

Every pipeline output carries a face census (`faceCount`, the two largest `faceAreas`), written by
the recorders. A fixture whose two largest faces are within 5% of each other is a near-tie: give it
`pipelineExcluded: { "reason": "..." }` in the manifest or select another photo. At least one pipeline
fixture must have a largest face at least 20% larger than the next on every platform. Each model
needs its minimum of pipeline fixtures (`MIN_PIPELINE_FIXTURES`). `npm run golden:e2e-fixtures`
prints the pipeline fixtures whose top label is stable enough (margin above 0.02 in every set) for
end-to-end flows.

Commit changed references on their own, with a message that says **why** the outputs changed (for
example a new model version or a runtime upgrade), as required by constitution Principle IV. A
reference whose model checksum no longer matches the lock fails `golden-preflight` with
"reference is stale".

### Display goldens (003)

The classifiers' result wording is checked against the native Android formatter, with no device:

- `npm run golden:display-cases` writes `golden/display/cases.json` from the committed references and
  synthetic vectors around every threshold (`-- --check` fails when it is stale).
- `npm run golden:record-display -- --native <path to facebreak>` clones the native checkout into a
  temporary directory (the given checkout is never written), runs
  `tools/golden-recorder/DisplayGoldenRecorderTest.kt` under Robolectric with JDK 17 and writes one
  `golden/display/<classifier>.json` per classifier, then prints `git diff --stat golden/display`.
  In CI: `gh workflow run record-references.yml -f set=display` and download `references-display`.
  Re-record after a change to the cases or to the native app, and commit the result with the reason.
- `npx jest tests/golden/display` replays every case through the TypeScript rules and names the
  classifier, case, locale, form, vectors and first differing line on a mismatch.
- `npm run golden:e2e-lines` writes `e2e/flows/expected-lines.json`, the first lines the Maestro
  parity flows assert (`-- --check` fails when it is stale).
- `npm run i18n:import -- --native <path to facebreak>` (008) re-imports every native locale:
  `packages/core/src/i18n/en-results.ts`, the translation records `i18n/locales/<tag>.json` and the
  generated tables (`npm run i18n:build`). Edited translations are kept; changed native text under
  them is listed as a conflict (exit 1). `npm run i18n:status` reports per-locale origin counts,
  pending reviews and entries identical to English; `npm run i18n:apply -- <batch.json>` and
  `npm run i18n:review` add and review translation batches; `npm run i18n:cldr` regenerates the
  CLDR number and plural table.

### Fixtures and models

- `npm run fixtures:select -- --dataset <dataset root>` chooses the fixtures deterministically and
  writes `golden/fixtures.manifest.json` plus a contact sheet for review
  (`fixtures/private/contact-sheet.png`). The maintainer reviews it and sets `approvedBy`.
  `--models A,B` re-selects only those models and keeps every other fixture; new fixtures carry
  their own `approvedBy`. `--census <golden-results.json | golden/references>` drops pipeline
  fixtures that were near-ties or had no face and picks replacements.
- `npm run fixtures:synthetic` regenerates the committed synthetic frames and the still images for
  004 (`fixtures/synthetic/still/`: EXIF orientations 1 to 8, a transparent PNG, a corrupt JPEG),
  each listed in `fixtures/synthetic/synthetic.json` with the property `golden-preflight` verifies.
- `npm run fixtures:still -- --dataset <root> --two-faces <pipeline fixture> --face <fixture>` writes
  the private still images (`still/two-faces`, `still/50mp`) and their manifest entries.
- `npm run fixtures:publish -- --repo <local faces-ml-models checkout>` prepares a commit with the
  fixture images in the private repository; the maintainer pushes it and updates
  `source.commit` in `golden/models.lock.json`.
- `npm run assets:lock -- --commit <sha>` rewrites `golden/models.lock.json` from the models at a
  commit of the private repository.

## Fake camera

Test and development builds read launch arguments
([contracts/test-build-launch.md](specs/001-test-ci-foundation/contracts/test-build-launch.md)):
`frameSource=fake fixture=synthetic/gradient` replays a fixture through the same `FrameSource`
interface as the real camera. Production builds contain no fake-source code: `metro.config.js`
replaces `src/testing/` with `src/testing-stub/`, and the `release-guard` check proves it on the
exported production bundles.

The live screen adds these arguments
([002 contracts/test-launch.md](specs/002-live-camera-classification/contracts/test-launch.md)):

| Argument | Values | Default |
|---|---|---|
| `fixture` | one fixture ID, or a comma-separated list replayed as one sequence (`age/pipeline-03,synthetic/gradient`) | - |
| `cameraPermission` | `real`, `not-asked`, `granted`, `denied`, `permanently-denied` | `granted` with the fake source, `real` with the camera |
| `permissionAnswer` | `grant`, `deny`, `deny-permanently` (what the fake system prompt answers) | `grant` |
| `cameras` | `front,back`, `front`, `back`, `none` | `front,back` with the fake source, the device's cameras with the camera |
| `catalogue` | `default`, `test` (adds an unlocked and a locked test classifier) | `default` |
| `entitlement` | `free`, `pending`, `premium`: since 006 a shorthand for the fake store (ownership and the cached status; see Premium below) | unset (free) |
| `locale` | `en`, `es` (the display language; 003) | `en` |

Production builds ignore `entitlement` and `locale`: the premium status comes from the real store
(006), and the language stays English until a later feature adds the device locale.

With `frameSource=camera` the default rate is 30 fps (the fake source keeps 5). Test builds also show
a diagnostics strip (`frame-source-id`, `frame-count`, `active-lens`, `premium-requests`,
`first-result-ms`, `results-per-second`) that production builds do not contain. The Maestro flows
`live-age`, `live-permission`, `live-controls` and `live-offline` (airplane mode on Android, SC-009)
drive the live screen on the fake camera. The 003 flows `classifiers-free`, `classifiers-free-2`, `classifiers-premium`,
`classifiers-parity`, `classifiers-parity-2`, `classifiers-spanish` and `classifier-persistence`
cover every classifier, the premium marking, the framing, the Spanish wording and the saved choice.

### Still screen (004)

Gallery and Take Picture in the live screen's bottom bar open the still screen
([004 contracts/still-screen.md](specs/004-still-image-analysis/contracts/still-screen.md)). The photo
comes from the system photo picker or the system camera; the app asks for no photo-library or
microphone permission, and **Take Picture never writes to the photo library**: the picture goes to the
app's cache, is copied into a downscaled working copy (`Paths.cache/still/`) and deleted when the
screen is left or the app starts cold. Image bytes never leave the device
(`tests/repo/still-privacy.test.ts` scans the still code for library writes and network calls).

Test builds replace the system picker and camera with scripts (contracts/image-source.md):

| Argument | Values | Default |
|---|---|---|
| `stillLibrary` | comma-separated steps for Gallery requests: a fixture ID (`age/pipeline-01`, `still/exif-6`), `cancel`, `error` | unset (the real picker) |
| `stillCapture` | the same, for Take Picture requests | unset (the real camera) |
| `stillViewports` | `;`-separated `zoom,panX,panY` presets (relative to a 360 x 640 pt view), applied with the `still-viewport-<n>` buttons | none |

The still screen's test diagnostics (`still-requests`, `still-library-writes`, `still-missing-fixtures`, `still-seq`,
`still-box-centred`, `still-first-result-ms`, `still-last-result-ms`, `still-cache-files`) are absent from production builds. The Maestro flows
`still-gallery`, `still-capture`, `still-zoom`, `still-reclassify`, `still-survival` and `still-large`
(tag `large`; it needs the private `still/50mp` fixture and records a skip without it) drive it.

### Share (005)

**Share** in the bottom bar of the live and still screens sends the result as one JPEG through the
system share sheet ([005 contracts](specs/005-share-result/contracts/)). The image is the photo or
live frame on screen with the box and result lines, a header ("<classifier> prediction brought to
you by *FaceBreak*") and the entertainment disclaimer. It is composed natively by the local module
`modules/share-image` from a layout computed in `@facebreak/core` (`packages/core/src/share`).
Share is hidden on the live screen without camera access, and disabled while there is no result or
while a share is in progress.

Share images stay in the app's private cache: `Paths.cache/share/` holds **at most one** file. It
is replaced by the next share, deleted after a failure, and swept at cold start. Nothing is saved to
the photo library, the image carries no EXIF, GPS or XMP metadata, and only the image is shared, with
no text or link (`tests/repo/share-privacy.test.ts` scans the share code for library writes, network
calls and extra share fields).

Test builds take one more launch argument
([005 contracts/test-launch.md](specs/005-share-result/contracts/test-launch.md)):

| Argument | Values | Default |
|---|---|---|
| `shareScript` | comma-separated steps answered by the recording share target, one per share: `complete`, `cancel`, `fail`, `compose-fail`; an exhausted script answers `complete` | unset (the real share sheet, still recorded) |

The share diagnostics (`share-count`, `share-attachments`, `share-outcome`, `share-files`,
`share-frame-match`, `share-interactions`, `share-last-ms`) come from `src/testing/` and are
absent from production builds (release-guard surface `recording-share-target`). The Maestro flows
`share-still`, `share-live`, `share-availability` and `share-failure` drive Share on both
platforms and never open the real sheet.

`golden-share-android` and `golden-share-ios` (device lanes, `goldenLevel=share`) compose the six
reference cases (`still-fit`, `still-zoom-pan`, `live-front-mirrored`, `long-result`,
`ancestry`, `rtl`) on the device and compare each JPEG with
`golden/references/share/<platform>/<case>.png`: they fail on a missing reference, a size mismatch,
more than 1 % of pixels differing by more than 24, or any EXIF/XMP metadata. To record or refresh the
references, download the CI device-lane artifact (`gh run download <run id> -n verify-android -D <dir>`,
likewise `verify-ios`), run `npm run golden:record-share -- --from <dir>`, review the PNGs it writes,
and commit them with the reason.

### Premium (006)

The **premium indicator** in the live screen's top start corner shows Free, Pending or Premium (the
native app's icons) and opens the **Premium screen** (`/premium`): status, the product with its
store price, **Purchase Premium!** (disabled with a reason while premium, pending, busy or when the
store has no product), **Restore Purchases**, the outcome message and Back. Choosing a locked
classifier opens the same screen and selects that classifier if premium arrives during the visit
([006 contracts](specs/006-premium-purchase-restore/contracts/)). One non-consumable product,
`premium`, bought through Google Play Billing 9.2.1 or StoreKit 2 in the local module
`modules/store-billing`; the decisions (verification, pending, refunds, the two-launch downgrade,
retries) live in `@facebreak/core` (`packages/core/src/premium`). The last known status is cached in
`entitlement.json` in the app's documents, so an owner is premium offline from the first frame.
Nothing about a purchase leaves the device besides the store's own calls
(`tests/repo/premium-privacy.test.ts`).

Test builds use a **fake store** by default (development builds the real one; production always the
real one) with these launch arguments
([006 contracts/test-launch.md](specs/006-premium-purchase-restore/contracts/test-launch.md)):

| Argument | Values | Default |
|---|---|---|
| `store` | `fake`, `real` | `fake` in test builds, `real` in development |
| `storeOwned` | `none`, `owned`, `family`, `pending` | `none` |
| `storeProduct` | `available`, `unavailable` | `available` |
| `storePrice` | `<price>,<ISO currency>` | `$1.99,USD` |
| `storeQuery` | comma list of `ok`, `fail`, `delay:<ms>` (the last repeats) | `ok` |
| `storePurchase` | comma list of `success`, `pending`, `canceled`, `declined`, `error`, `already-owned`, `unverified`, `unavailable` (one per tap, the last repeats) | `success` |
| `storeRestore` | `auto`, `found`, `none`, `error` | `auto` |
| `storeAck` | `ok`, `fail` | `ok` |
| `storeRetrySeconds` | 1 to 600 | `60` |

The fake store's controls (`fake-store-pending-completes`, `fake-store-pending-declined`,
`fake-store-revoke`, `fake-store-online`, `fake-store-reset`) and diagnostics (`store-kind`,
`store-acks`, `store-queries`, `entitlement-cache`) show on the live and Premium screens of test
builds only (release-guard surface `fake-store`). The Maestro flows `premium-first-launch`,
`premium-purchase`, `premium-locked-classifier`, `premium-outcome-canceled`,
`premium-outcome-failures`, `premium-pending`, `premium-restore` and `premium-revoke` cover every
story on Android with the fake store.

**Play public key.** Android verifies each purchase's signature with the app's Play licensing public
key, read at build time from the environment variable `FACEBREAK_PLAY_PUBLIC_KEY` (Play Console →
the app → Monetize → Monetization setup → Licensing, the base64 key). It is required for production
prebuilds only (the build fails without it), optional otherwise, and **never committed**. No CI job
needs it.

**Maintainer steps before a store release** (not automated; they need store accounts):

1. App Store Connect: create the non-consumable in-app purchase `premium` with Family Sharing on.
2. Set `FACEBREAK_PLAY_PUBLIC_KEY` in the release build environment.
3. Run the real-store spot checks in
   [quickstart §5](specs/006-premium-purchase-restore/quickstart.md#5-real-store-spot-checks-maintainer-before-each-store-release-not-ci):
   Play purchase, pending, refund; the native 1.54 upgrade; iOS purchase, Ask to Buy, restore,
   Family Sharing and a sandbox refund.
