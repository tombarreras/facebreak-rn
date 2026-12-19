# Implementation Plan: Share Result

**Branch**: `005-share-result` | **Date**: 2026-12-18 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/005-share-result/spec.md`

## Summary

Add Share to the live and still screens: on tap, freeze what the user sees (photo, face box, result
lines, classifier, settings), compose one JPEG with the header "<Classifier> prediction brought to
you by *FaceBreak*" and 003's entertainment line, write it to app-private cache, and hand only that
image to the system share sheet ("Send to…" on Android). Share is hidden on live without camera
access, disabled with no result, ignores repeated taps, shows a translated "Failed to share image" on
failure, keeps at most one share image on the device, and never writes to the photo library.

Technical approach ([research.md](research.md)):
- **Snapshot** (§2, §3): live uses the frame the displayed result came from (`LiveViewState.frame`,
  new), scaled with cover fit and mirroring to the preview area's device pixels; still re-renders the
  004 working copy at the visible viewport with 004's `renderPlan` at a 4096-px cap.
- **Core composition** (§4, §6, §7): a pure `composeShare(snapshot, metrics)` produces a
  platform-free `ShareComposition` (photo layer, box, bands, positioned text runs with the italic
  logo run); wrapping uses word widths measured once natively.
- **Native drawing** (§5): a new local Expo module `modules/share-image` draws the composition with
  Canvas / CoreGraphics + CoreText and writes JPEG q100 without metadata.
- **Hand-off** (§1, §10): `expo-sharing` 58.0.24 behind a core `ShareTarget` port; a recording fake
  driven by `shareScript` for tests, guarded out of production by the release guard.
- **Controller** (§8, §9): a pure `shareReducer` gives the double-tap guard, clean-up
  (clear before compose, delete on failure, cold-start sweep), the failure message and the review
  streak hook.

## Technical Context

**Language/Version**: TypeScript 6.0.3 (`strict`), Node.js 24 for tooling; Kotlin and Swift in the
new `modules/share-image` local Expo module.

**Primary Dependencies**: existing: Expo SDK 58 (`expo` 58.0.26), React Native 0.88.1, React 19.3.0,
`expo-router` 58.0.32, `expo-file-system` 58.0.14, `react-native-vision-camera` 5.2.5,
`@expo/vector-icons` 15.1.1, 004's `modules/still-image` working copies and `renderPlan`. New
(pinned): `expo-sharing` **58.0.24** (research §1), no config plugin. No other change.

**Storage**: in memory: the share controller state and the snapshot until composed. On disk,
app-private cache only: `cache/share/<token>.jpg` (at most one), written via `.part` + rename;
cleared before each share, on failure, and at cold start. Nothing in the photo library, nothing sent
anywhere except to the share target the user picks.

**Testing**: Jest 30.5.2 (core in Node; app project with `jest-expo` and the module mocks; tests
project for repo checks), Maestro 2.12.1 flows against the fake camera, scripted image source and
recording share target on Android and iOS in CI; a new `golden-share` device step comparing rendered
images with per-platform references; release guard; existing goldens unchanged.

**Target Platform**: Android (minSdk 26; CI emulator API 35 and the 16 KB lane) and iOS (Expo 58
minimum; CI simulator). All device work runs in CI (Windows dev machine).

**Project Type**: mobile app (Expo, CNG) with the `@facebreak/core` workspace package.

**Performance Goals**: SC-001 share sheet ≤ 1 s after the tap on a mid-range device (budget in
research §14: measure ≤ 30 ms, compose + encode ≈ 150–300 ms, still region decode ≤ 200 ms); CI bound
tap → hand-off < 3 s. Live classification is not slowed: no extra per-frame work (A-7).

**Constraints**: snapshot taken synchronously at the tap (FR-005, FR-006); output = on-screen area in
device pixels, cap 4096 px (A-8); JPEG q100 with no metadata (FR-017); only the image is attached
(FR-020); ≤ 1 share file at any time (FR-026); no network, no logging of shared content (FR-027);
fake only in test/dev builds (FR-028); no new `.so` (16 KB); no new permission (004 `permissions`
check); per-flow Maestro budget 3 min Android / 6 min iOS.

**Scale/Scope**: 7 core modules (`share/snapshot`, `header`, `text-layout`, `compose`, `controller`,
`files`, `reference`), 2 small core changes (`LiveViewState.frame`, share pause flag), 1 native
module (2 functions), 3 adapters, 1 hook + 1 banner, 4 strings, 1 test-only surface, 1 launch
argument, 4 Maestro flows, 1 device golden step, 1 repo test, 6 × 2 reference images.

No NEEDS CLARIFICATION remains: every open point is settled in [research.md](research.md) (§1–§14,
clarify assumptions, A-6 to A-24).

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-checked after Phase 1 design (below).*

| Principle | Requirement | How this plan complies | Status |
|-----------|-------------|------------------------|--------|
| **I. Spec First** | Spec, plan and tasks before production code; behaviour changes update the spec first | `spec.md` is clarified (Session 2026-12-18) with its checklist; the plan adds no behaviour beyond it. Interpretations (live pixels = the classified frame, still re-render at 4096 cap, banner instead of toast, share pause keeps the window, RTL reference rendered from test-only strings until 008, review-streak hook) are A-6 to A-24 in research.md, each tied to a requirement | PASS |
| **II. Pure TypeScript Core** | Logic in the core; no RN/Expo/native imports; Jest in Node; thin adapters; every core module tested | Snapshot, enabled rules, header template, wrapping and shrinking, layout and non-overlap, mirroring, output size, controller (double tap, clean-up, failure message, interaction), file naming and reference comparison live in `packages/core/src/share/`, each with `*.test.ts`. The native module only measures and draws a given composition; adapters only move data. `core-boundary` enforces imports | PASS |
| **III. Injectable Camera Pipeline** | Injected frames through the same interface; camera features testable without a camera | Live shares use the `Frame` that came through the `FrameSource` interface, so the fake camera drives every live share in Jest, emulators, simulators and CI; still shares use 004's scripted image source. No path needs a physical camera | PASS |
| **IV. Golden-Output Model Tests** | Shipped models have golden tests; pass before runtime/preprocessing changes merge; intentional changes called out | No model, runtime, preprocessing or display-rule change; model, pipeline and display goldens stay unchanged and gate on both platforms. `LiveViewState.frame` adds a field without changing outputs. The new share reference images follow the same discipline: recorded from CI, any change called out in the PR | PASS |
| **V. End-to-End Coverage with Maestro** | Each user-facing feature has a Maestro flow for its primary scenario; fake camera only; passes on iOS and Android | Four flows cover every story's primary scenario (US1 `share-still`, US2 `share-live`, US3 `share-availability`, US4 `share-failure`), all on the fake camera with the recording share target, on Android and iOS; the real share sheet is never opened in automation | PASS |
| **VI. No Secrets in the Repository** | No keys, keystores, profiles, credentials, `.env*` | No new secret; CI reuses `FACEBREAK_ASSETS_TOKEN` for private face fixtures. Reference images are synthetic (no faces, no fixtures) and committed like `fixtures/synthetic/` (A-18); share images live only in the device cache | PASS |
| Tech constraints | Expo + TS strict; platform code behind shared interfaces; on-device; no network; Jest + Maestro; entertainment framing | `ShareTarget` and the composer are ports with one implementation per platform behind one TS API; the shared image carries 003's entertainment line (and Ancestry line) so the result is presented as entertainment wherever it travels (FR-014) | PASS |
| Privacy | Results leave the device only when the user explicitly shares; no analytics; no data collection | Sharing is the explicit user action the constitution allows. Only the image is attached; no network code, analytics or logging; app-private cache with ≤ 1 file, swept at cold start; no library write; enforced by `share-privacy` repo test and the `permissions` check | PASS |
| Release & migration | App ID, versionCode, feature parity | IDs unchanged. Parity: native Share on live and still (inventory §2–§4) is ported with the spec's approved differences (disabled without a result, disclaimer, legible header, translated error, clean-up, exact frame, iOS) | PASS |
| Workflow & gates | Constitution Check; typecheck, lint, Jest, golden, Maestro gates | This section; all gates run in `npm run verify` and the CI `gate`, with the new flows, device step, surface and repo test added | PASS |
| Delegated reviews | Maintainer review steps done by the agent and recorded | English share strings reviewed and recorded in research.md; reference images and the `share-live` fixture choice are implement-stage reviews, listed there | PASS |

**Result**: no violations. No exception is needed.

### Post-design re-check (after Phase 1)

Re-checked against [data-model.md](data-model.md) and [contracts/](contracts/):
- `share-core.md` uses plain TypeScript types only; `ShareComposition` is data and
  `share-image-module.md` draws it without decisions (II);
- the live snapshot's frame is the `FrameSource` frame, so the fake camera covers it (III);
- no golden reference changes; `pipeline.test.ts` is extended, not edited (IV);
- every story maps to a flow in `test-launch.md` and a row in `quickstart.md` (V);
- the recording target is a registered release-guard surface with a stub (FR-028); no committed
  secret or private image (VI).

Still PASS. Known risks, tracked and not exceptions:
- **Android pause during the chooser**: if a device keeps the activity resumed under the chooser, no
  pause happens and the camera keeps running; both paths keep the averaging window (A-13).
- **Font differences across OS versions** can move reference pixels; the 1 %/24 tolerance absorbs
  antialiasing, and references are per platform and per CI image. A CI image update that changes
  system fonts needs re-recorded references, called out in that change.
- **`measureText` sync call on iOS/Android** costs one bridge round trip per share (≈ 100–200
  strings); within budget. If it is slow on the reference device, it moves to an async batch with no
  core change.
- **RTL rendering** is unit-tested in the core and rendered on both platforms by the `rtl` reference
  case, built from fixed test-only Arabic strings because no RTL locale exists before 008 (A-16).
- **Reference-device criteria** (SC-001 device figure) are "not measured" until recorded after merge.

## Project Structure

### Documentation (this feature)

```text
specs/005-share-result/
├── spec.md
├── plan.md              # this file
├── research.md          # decisions §1-§14, assumptions, A-6..A-24, delegated reviews
├── data-model.md        # snapshot, control, composition, controller, files, reference cases
├── quickstart.md        # validation guide
├── contracts/
│   ├── share-core.md          # core modules and signatures
│   ├── share-image-module.md  # local Expo module: measureText, composeShareImage
│   ├── share-ui.md            # bottom bar, hook, screens, banner, strings, adapters
│   └── test-launch.md         # shareScript, surface, diagnostics, checks, Maestro flows
├── checklists/requirements.md
└── tasks.md             # Phase 2 (/speckit-tasks, not created here)
```

### Source Code (repository root)

New (+) and changed (~) paths; everything else is as 001–004, 009 and 010 left it.

```text
package.json                         ~ dep: expo-sharing 58.0.24; script golden:record-share
app/_layout.tsx                      ~ (via src/ui/cold-start.ts) sweep cache/share too

modules/share-image/                 + local Expo module (contracts/share-image-module.md)
├── expo-module.config.json, index.ts, mock.ts, index.test.ts
├── android/…/ShareImageModule.kt    + Canvas/Paint drawing, BitmapRegionDecoder, JPEG encode
└── ios/ShareImageModule.swift       + CGContext/CoreText drawing, ImageIO encode (+ podspec)

packages/core/src/
├── share/                           + snapshot.ts, header.ts, text-layout.ts, compose.ts,
│                                      controller.ts, files.ts, reference.ts, index.ts (+ tests)
├── live/pipeline.ts                 ~ LiveViewState.frame
├── live/screen-state.ts             ~ sharing / pausedForShare, share-started / share-ended
├── i18n/messages.ts, en.ts          ~ bar.share, share.header, share.chooserTitle, share.failed
└── index.ts                         ~ export share

src/
├── adapters/share/                  + share-files.ts, share-composer.ts, system-share-target.ts (+ tests)
├── adapters/launch-args.ts          ~ shareScript
├── config/built-features.ts         ~ share
├── testing/                         + recording-share-target.ts, share-test-diagnostics.tsx (+ tests)
├── testing-stub/                    + stubs for both
├── ui/app-services.ts               ~ interactions: InteractionSink (no-op until 007)
├── ui/cold-start.ts                 ~ sweep cache/share
├── ui/share/                        + use-share.ts, ShareFailedBanner.tsx (+ tests)
├── ui/live/                         ~ BottomBar.tsx (share label, enabled/busy), LiveScreen.tsx,
│                                      use-live-session.ts (snapshot, pause flag), live-environment.tsx
└── ui/still/                        ~ StillScreen.tsx, use-still-session.ts, still-environment.tsx

scripts/golden/record-share.ts       + references from device results (+ test)
scripts/verify/checks/golden-device.ts ~ share mode (golden-share-android / -ios) (+ test)
scripts/verify/release-guard/surfaces.json ~ recording-share-target
src/testing/golden-runner.ts         ~ goldenLevel share: compose SHARE_REFERENCE_CASES
golden/references/share/{android,ios}/*.png  + recorded from CI (A-18)
tests/repo/share-privacy.test.ts     + research §11
e2e/flows/                           + share-still, share-live, share-availability, share-failure
```

**Structure Decision**: keep the single Expo app plus `packages/core`. Share logic gets its own core
folder (`share/`) next to `live/` and `still/`; the two screens only build snapshots and render the
control. Native drawing goes into a third local module under `modules/`, like 002's detector and
004's still-image module, so neither existing module changes. Test-only code follows the
`src/testing/` + stub pattern.

## Implementation notes for tasks

Order that keeps the gate green at each step:
1. Core: `files`, `header`, `text-layout`, `compose` (with FR-016 tests over 003's longest results),
   `controller`, `snapshot` + controls, `reference`; `LiveViewState.frame`; share pause flag;
   messages.
2. `expo-sharing` dependency and app-config test (no plugin, no new permission); `share-privacy`
   repo test.
3. `modules/share-image` (Android first, iOS in CI), mock, typecheck/lint includes.
4. Adapters: share files (+ cold-start sweep), composer, system target; `InteractionSink` in
   `AppServices`.
5. Test-only surface with stubs and registry entry; `shareScript` launch argument; diagnostics.
6. UI: `useShare`, banner, `BottomBar` share control, live and still wiring, `BUILT_FEATURES` share;
   app Jest tests.
7. Golden runner share mode, `golden-device` share check, `golden:record-share`.
8. Maestro flows; full CI on both platforms; record references from the first run, review them and
   the `share-live` fixture under "Delegated reviews"; re-run.
9. Manual reference-device check (quickstart §4), recorded after merge.

Maintainer touchpoints (not blockers): the post-merge reference-device check (no cost, no
credentials).

## Complexity Tracking

No constitution violation. Added complexity, justified:

| Addition | Why Needed | Simpler Alternative Rejected Because |
|-----------|------------|-------------------------------------|
| New dependency `expo-sharing` | Standard share sheet on both platforms with a FileProvider and chooser title (FR-019, FR-020) | RN `Share` cannot share a file on Android; a hand-written intent duplicates expo-sharing on two platforms |
| A third local native module (`share-image`) | Draw text with platform fonts and encode JPEG without metadata, identically on both platforms (FR-010 to FR-017) | Skia (≈ 6 MB, new `.so`, still needs export); view-shot (screen-scale raster, layout in React, no control of size or metadata) |
| Per-platform reference images and a device step | Spec Verification and SC-003 require rendered-image comparison on iOS and Android | Jest-only checks cannot see fonts, antialiasing or JPEG output |
