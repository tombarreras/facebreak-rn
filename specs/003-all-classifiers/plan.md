# Implementation Plan: All Classifiers, Display Rules & Golden Parity

**Branch**: `003-all-classifiers` | **Date**: 2026-12-18 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/003-all-classifiers/spec.md`

## Summary

Grow 002's Age-only live screen into FaceBreak's full set of eleven classifiers (14 models), with
every native display rule ported as a pure, table-tested core function; prove the text matches the
native app with display-text goldens recorded from the native Kotlin formatter; pick masculine or
feminine wording with GenderModel2 in gendered locales; mark and lock the two premium classifiers;
show the entertainment and Ancestry lines; and remember the chosen classifier on the device.

Technical approach ([research.md](research.md)):
- Rules live in `packages/core/src/classifiers/rules/`, one per Appendix A section, ported expression
  by expression with float32 emulation (`Math.fround`) and native comparison types (§1, §2).
- Percentages use a pure TypeScript half-even formatter with per-locale patterns, not `Intl` (§3).
- Display goldens: a deterministic case generator in the core, a Robolectric recorder run against the
  native app in a temporary clone (CI workflow), and a Jest suite in the verify gate with exactly two
  named exceptions, D5 and D6 (§5, §6).
- GenderModel2 runs once per frame on the classifier's own crop only for gendered classifiers in
  gendered locales, which are computed from the string tables (§4).
- en and es result strings are imported mechanically from the native resources (§7); production stays
  English until 008 (A-5).
- Selection persists in a small JSON file through `expo-file-system` behind a core port (§9).
- No new dependencies (A-15). Model and pipeline goldens are unchanged.

## Technical Context

**Language/Version**: TypeScript 6.0.3 (`strict`), Node.js 24 for tooling; Kotlin only in the
recorder file `tools/golden-recorder/DisplayGoldenRecorderTest.kt` (runs inside a temporary clone of
the native app, JDK 17).

**Primary Dependencies**: unchanged from 002: Expo SDK 58 (`expo` 58.0.26), React Native 0.88.1,
React 19.3.0, `react-native-fast-tflite` 3.0.1, `react-native-vision-camera` 5.2.5,
`expo-file-system` 58.0.14 (now also for preferences), `@expo/vector-icons` 15.1.1 (crown marker),
`react-native-launch-arguments` 4.1.1. Recorder side: the native app's own Robolectric and mockk.
No new package, no version change (A-15).

**Storage**: `preferences.json` in the app's document directory holding the selected classifier ID
(FR-033); nothing else stored; nothing leaves the device.

**Testing**: Jest 30.5.2 (core in Node; tests project for display goldens and repo checks; app project
with `jest-expo`), 001's model and pipeline goldens on device (unchanged), Maestro 2.12.1 flows on the
fake source on Android and iOS in CI.

**Target Platform**: Android (Expo 58 minimum SDK; CI emulator API 35 and the 16 KB lane) and iOS
(Expo 58 minimum; CI simulator). Device builds and runs happen only in CI (Windows dev machine).

**Project Type**: mobile app (Expo, CNG) with the `@facebreak/core` workspace package.

**Performance Goals**: a chosen classifier shows its result within 2 s on CI devices, model load
included (SC-004); 002's live rates are kept: the extra GenderModel2 inference runs only for 4
classifiers in gendered locales (not in production until 008), about one small model run per frame.

**Constraints**: text identical to native except D5/D6 (FR-024); float32 arithmetic parity (FR-009);
core stays platform-free (Principle II); offline; no new test tolerance (US2 AC2); per-flow Maestro
budget 3 min Android / 6 min iOS; GitHub API budget for the one recording workflow run.

**Scale/Scope**: 11 classifiers, 10 rule modules, ~330 result strings in en and es, 128 compound-name
table entries, ~3,000 display golden cases (estimate: synthetic set × locales × forms), 5 Maestro
flows, 2 new test-only surfaces.

No NEEDS CLARIFICATION remains: every open point is settled in [research.md](research.md) (§1 to §12,
A-1 to A-18).

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-checked after Phase 1 design (below).*

| Principle | Requirement | How this plan complies | Status |
|-----------|-------------|------------------------|--------|
| **I. Spec First** | Spec, plan and tasks before production code; behaviour changes update the spec first | The spec is clarified (Session 2026-12-18, research A-1 to A-4) and its checklist passes. The plan adds no behaviour beyond the spec; interpretations (production English until 008, entitlement constant before 006, Gender-form failure handling, float32 averaging, "Trace of " kept untranslated) are recorded as assumptions A-5 to A-18. Changes to 002's seams (`ClassifierDefinition`, `PickerEntry`, `Messages` keys, `LivePipeline` options) are the ones 002's contracts reserved for 003 | PASS |
| **II. Pure TypeScript Core** | Logic in the core; no RN/Expo/native imports; Jest in Node; thin adapters; every core module tested | Catalogue, every display rule, percent formatting, display names, gender-form choice, gendered-locale list, entitlement rule, picker entries, framing rule, selection state machine and display-golden case generation and comparison live in `packages/core/src/{classifiers,i18n,preferences,golden}/`, each with `*.test.ts`. Adapters only read/write the preferences file, render the crown and framing texts, and read launch arguments. The existing `core-boundary` check enforces it | PASS |
| **III. Injectable Camera Pipeline** | Injected frames through the same interface as the camera; camera features testable without a camera | All classifiers run through 002's `LivePipeline` on `Frame`s from any `FrameSource`; the gender-form run uses the same `classify` port. Every flow uses the fake source; entitlement and locale are injectable in test builds (new launch arguments) | PASS |
| **IV. Golden-Output Model Tests** | Shipped models have golden tests; they pass before runtime/preprocessing/postprocessing changes merge; intentional output changes called out | All 14 models keep 001's model and pipeline goldens, unchanged and gating on both platforms (FR-025). This feature changes postprocessing (display rules), so it adds display-text goldens recorded from the native formatter, in the verify gate (FR-021, FR-022); the only deviations are the named D5/D6 exceptions (FR-024). The float32 averaging change (A-10) does not affect single-frame goldens. Re-recording is a documented command whose diff is reviewed | PASS |
| **V. End-to-End Coverage with Maestro** | Each user-facing feature has a Maestro flow for its primary scenario; fake camera only; passes on iOS and Android | Five flows cover the Maestro primary scenario of every story (US1 to US6) on the fake source, run on Android and iOS in CI. Known limits recorded, not exceptions: US3's premium screen is 006's (the flow asserts the premium hand-off counter, A-7); US5 AC3 needs 006 to change status mid-launch (unit and app tests, A-8) | PASS |
| **VI. No Secrets in the Repository** | No keys, keystores, profiles, credentials, `.env*` | No new secret. The recording workflow reuses `FACEBREAK_ASSETS_TOKEN` and writes a placeholder `google-services.json` only inside its temporary clone. Model files and fixture images stay gitignored; display goldens hold only score vectors and text | PASS |
| Tech constraints | Expo + TS strict; platform code behind shared interfaces; on-device TFLite; no network for classification; Jest + Maestro; humorous models presented as entertainment | Persistence sits behind `PreferenceStore`; inference stays on device; the spec's tone section is honoured and every result carries the entertainment line, Ancestry also the "not a DNA test" line (FR-029, FR-030) | PASS |
| Privacy | No ads/analytics/tracking; frames and results never leave the device | The only stored value is the classifier ID, on the device (FR-033). No network code is added | PASS |
| Release & migration | App ID, `premium` product, premium unlocks Ancestry and Character Flaws; feature parity | Tiers match the constitution; unlocking is 006's. Every native classifier and rule is ported; D1 to D6 are spec-approved differences | PASS |
| Workflow & gates | Constitution Check; typecheck, lint, Jest, golden, Maestro gates | This section; the display goldens run inside Jest, so `npm run verify` and the CI `gate` cover them without a new job; device goldens and flows run as before | PASS |
| Delegated reviews | Maintainer review steps done by the agent and recorded | Wording review recorded in research.md; the display goldens, e2e fixture choices and imported strings are listed there as pending implement-stage reviews | PASS |

**Result**: no violations. Complexity Tracking is empty.

### Post-design re-check (after Phase 1)

Re-checked against [data-model.md](data-model.md) and [contracts/](contracts/):
- `classifiers.md`, `strings.md`, `selection-persistence.md` (core part) and `display-goldens.md`
  (comparison) use plain TypeScript types only; the file adapter and the recorder are outside the
  core (II);
- the two new test-only controls are registered release-guard surfaces with stubs (III, 002 FR-040);
- display goldens are committed, reviewable JSON with lossless scores and a regeneration command,
  and the comparator allows only D5 and D6 (IV);
- every user story maps to a flow in `test-launch.md` and a row in `quickstart.md` (V);
- the recording path never writes to the native repository and stores no credential (VI).

Still PASS. Known risks, tracked and not exceptions:
- **JVM vs device percent rounding** (research §3): the recorder runs on the JVM; near-.5 ties could
  differ from Android ICU. The goldens decide; any disagreement is investigated on the native app in
  CI and recorded.
- **Flow time**: the parity flow relaunches per fixture; it is split if it nears the per-flow budget.
- **iOS face detection differences** may change which fixtures are e2e-stable; expectations are
  computed over all reference sets, including `ios`.

## Project Structure

### Documentation (this feature)

```text
specs/003-all-classifiers/
├── spec.md
├── plan.md              # this file
├── research.md          # decisions §1-§12, assumptions A-1..A-18, delegated reviews
├── data-model.md        # catalogue, vectors, context, goldens, selection state machine
├── quickstart.md        # validation scenarios
├── contracts/
│   ├── classifiers.md           # catalogue, rules, gender form, entitlements, picker, framing
│   ├── display-goldens.md       # cases, recorded files, recorder, comparison, gate
│   ├── strings.md               # keys, en/es import, percent formatting
│   ├── selection-persistence.md # PreferenceStore, SelectionController, file adapter
│   └── test-launch.md           # testIDs, launch arguments, surfaces, Maestro flows
├── checklists/requirements.md
└── tasks.md             # Phase 2 (/speckit-tasks, not created here)
```

### Source Code (repository root)

New (+) and changed (~) paths; everything else is as 001, 002, 009 and 010 left it.

```text
package.json                         ~ scripts: golden:display-cases, golden:record-display,
                                       golden:e2e-lines, i18n:import-display (no dependency change)

packages/core/src/
├── classifiers/
│   ├── definition.ts                ~ tier, gendered, display(averaged, DisplayContext)
│   ├── catalogue.ts                 ~ CATALOGUE (11), modelsToLoad; CATALOGUE_002 removed
│   ├── ancestry.ts … physical-features.ts  + one definition per classifier (thin)
│   ├── age.ts                       ~ definition only; rule moves to rules/age.ts
│   ├── rules/                       + common.ts (sort, rescale, names, fallback), ancestry.ts,
│   │                                  age.ts, character.ts, top-two.ts, eye-color.ts,
│   │                                  face-shape.ts, hair-color.ts (+ tables), hair-style.ts
│   │                                  (+ compounds), physical-features.ts  (+ *.test.ts each)
│   ├── gender-form.ts               + genderFormOf
│   ├── entitlements.ts              ~ EntitlementStatus, premiumEntitlements, CONSTANT_FREE
│   ├── picker.ts                    ~ premium flag, "<name>, premium" label; PREMIUM_MARKER removed
│   └── framing.ts                   + framingLines
├── i18n/
│   ├── messages.ts                  ~ new keys, createMessages(table, fallback), AppLocale
│   ├── en.ts                        ~ framing, picker.premium, classifier names
│   ├── en-results.ts, es-results.ts + generated from native resources
│   ├── locales.ts                   + messagesFor, isGenderedLocale
│   └── percent.ts                   + formatPercent
├── models/labels.ts                 ~ MODEL_LABELS for all 14 models
├── preferences/                     + store.ts (PreferenceStore, MemoryPreferenceStore),
│                                      selection.ts (SelectionController)  (+ tests)
├── live/pipeline.ts                 ~ locale, genderedLocale, gender-form run, DisplayContext
├── live/averaging.ts                ~ float32 accumulation (A-10)
└── golden/                          + display-cases.ts, display-schema.ts, display-compare.ts (+ tests)

src/
├── adapters/storage/file-preferences.ts   + expo-file-system PreferenceStore (+ test)
├── adapters/launch-args.ts                ~ entitlement, locale
├── testing/test-entitlement.ts, test-locale.ts       + test-only surfaces
├── testing-stub/test-entitlement.ts, test-locale.ts  + production stubs
├── testing/test-catalogue.ts, testing-stub/…         ~ default = CATALOGUE; tier/gendered fields
└── ui/live/
    ├── ClassifierPicker.tsx               ~ crown marker, premium testID
    ├── ResultFraming.tsx                  + framing lines (+ test)
    ├── LiveScreen.tsx                     ~ renders ResultFraming under ResultText
    ├── live-environment.tsx               ~ messages/locale, entitlements, preferences
    └── use-live-session.ts                ~ SelectionController, modelsToLoad, pipeline options

tools/golden-recorder/DisplayGoldenRecorderTest.kt   + Robolectric display recorder
scripts/golden/display-cases.ts, record-display.ts, e2e-lines.ts  + (+ tests)
scripts/i18n/import-display.ts                       + native strings → en/es tables (+ test)
.github/workflows/record-references.yml              ~ `display` choice (ubuntu, JDK 17, artifact only)
golden/display/cases.json, golden/display/<id>.json  + committed goldens
tests/golden/display.test.ts, display-coverage.test.ts  + display suite and guards
tests/repo/model-labels.test.ts                      ~ all 14 models
tests/repo/e2e-flows.test.ts                         ~ new testIDs; computed expectations
scripts/verify/release-guard/surfaces.json           ~ test-entitlement, test-locale
e2e/flows/                                           + classifiers-free, classifiers-parity,
                                                       classifiers-premium, classifier-persistence,
                                                       classifiers-spanish
```

**Structure Decision**: keep the single Expo app plus `packages/core`. Rules go into a new
`classifiers/rules/` folder so each Appendix A section has one file and one test file; persistence gets
its own core folder because 006 and 007 will reuse the store. Recorder code stays in `tools/` and is
only ever copied into a temporary clone of the native app. Test-only controls follow 001/002's
`src/testing/` plus stub pattern.

## Implementation notes for tasks

Order that keeps the gate green at each step:
1. Core foundations: `MODEL_LABELS`, `formatPercent`, message keys and the en/es import, `DisplayContext`,
   `ClassifierDefinition` changes (Age moved, 002 tests updated), float32 averaging.
2. Rules A.1 to A.9 with table-driven tests (SC-002), one classifier at a time, each added to
   `CATALOGUE` when its rule is done.
3. Display golden generator, schema, comparator and exceptions; `cases.json`; recorder and
   `golden:record-display`; the workflow choice; record in CI; commit the files; the display suite
   green (SC-001). Fix rules, never goldens, on mismatch.
4. Gender form in `LivePipeline` and `modelsToLoad`; gendered locales.
5. Entitlements, picker marker, framing component, test surfaces with stubs and registry entries.
6. Preferences store, `SelectionController`, file adapter, live-session wiring.
7. Maestro flows with computed expectations; full CI on both platforms.

Maintainer touchpoints (not blockers): none required. Delegated reviews in research.md are done by
the agent.

## Complexity Tracking

No constitution violations, so nothing to justify.
