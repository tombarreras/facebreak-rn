# Research: All Classifiers, Display Rules & Golden Parity

Started by the clarify stage on 2026-12-18 (assumptions A-1 to A-4); extended by the plan stage on
the same day. Sections 1 to 12 record the technical decisions (Decision, Rationale, Alternatives
considered). The Assumptions section records every non-obvious choice made without a human, under the
constitution's Autopilot rule. Delegated reviews are at the end.

What earlier features already built, and this plan reuses rather than re-plans:
- 001: model-level and pipeline-level goldens for all 14 models (`golden/references/**`), the
  fixture manifest, `cropFace` / `expandedBoundingBox` (native `BitmapCropper` and
  `FaceBoundingBoxExpander`, including the whole-frame fallback), `buildInputTensor`, the TFLite
  runner, the Kotlin golden recorder (`tools/golden-recorder/`), the verify command and CI gate.
- 009: GenderModel2 and HairStyleModel4 pipeline references on all 39 pipeline fixtures (this
  satisfies FR-038; no new recording of model outputs is needed), the `x86_64` and `ios` reference
  sets, `golden:e2e-fixtures` (fixtures whose top label has a margin above 0.02 in every set), the
  release-guard registry, the `record-references` workflow.
- 002: `LivePipeline` (detection, selection, crop, throttle, averaging per model and label, which is
  already D4), the `ClassifierDefinition` / `Catalogue` / `Entitlements` / `OpenPremium` seams, the
  picker UI and `chooseClassifier`, the Age rule (`classifiers/age.ts`), `Messages` with English only,
  the `catalogue` test launch argument and the test premium double, `live-result` and the Maestro
  harness.

---

## 1. Shape of the display rules in the core

**Decision**: one pure module per rule under `packages/core/src/classifiers/rules/` (`ancestry.ts`,
`age.ts`, `character.ts`, `top-two.ts` for Emotions and Gender, `eye-color.ts`, `face-shape.ts`,
`hair-color.ts`, `hair-style.ts`, `physical-features.ts`), each exporting a function
`(scores: ScoreVector[], ctx: DisplayContext) => string[]`. A `ScoreVector` is an ordered array of
`{ label, score }` in model label order. Shared helpers live in `rules/common.ts`: `sortDescending`
(stable, ties in label order, FR-010), `rescale`, `formatPercent`, `displayName` (A.10), and the
FR-023 fallback. Every `ClassifierDefinition.display` becomes a thin call: build the ordered vectors
from the averaged map with `MODEL_LABELS`, then call the rule. The 002 Age rule moves into
`rules/age.ts` unchanged (it already ports the native rule, float32 total included).

**Rationale**: FR-008 and FR-027 make the rules pure functions of scores, gender form and strings, so
they can be table-tested (SC-002) and replayed against display goldens (FR-022) in Node. Ordered
arrays avoid the JavaScript object-key trap that 002 hit for Age (numeric labels are enumerated first).

**Alternatives considered**: keeping `Record<string, number>` as the rule input (needs a label order
on the side anyway, and invites the key-order bug); one big switch in one file (hard to test and
review against Appendix A).

## 2. Float32 parity (FR-009)

**Decision**: every rule ports the native Kotlin expression by expression, keeping its numeric types:
- scores are float32: each input score is passed through `Math.fround` on entry;
- Kotlin `Float` arithmetic (sums with `.sum()` or a `0.0f` accumulator, `Float / Float`) is
  emulated with `Math.fround` after every operation;
- comparisons keep the literal's type: a `Float` literal (`0.33f`, the Face Shape weights `0.65f` …)
  becomes `Math.fround(c)`; a `Double` literal (`0.04`, `0.0625`, `0.05`, `0.1`, `0.2`, `0.25`,
  `0.35`, `0.08`, `0.5`, the Face Shape group bounds `0.4`, `0.3`, `0.2`, `0.14`, `0.07`, the `0.03`
  promotion gap, Hair Color `1.5` and `2`, Eye Color `0.85`) is compared as a double against the
  float score widened to double, exactly as Kotlin's `Float.compareTo(Double)` does;
- `Float * Double` (Hair Color `score * 1.5`) is a double product; Eye Color's `0.0` accumulator is a
  double sum.
Each rule file carries a comment table listing the native line and the type it keeps. Boundary unit
tests (spec Edge Cases) use the float32 nearest to each threshold and its two float32 neighbours.

**Rationale**: a score of `Math.fround(0.04)` is `0.039999999105…`, below the double `0.04`, so native
filters it out; using `Math.fround(0.04)` as the threshold would keep it. Only an expression-level port
makes boundary cases identical, and the display goldens (§5) then prove it.

**Alternatives considered**: plain double arithmetic everywhere (differs at thresholds and in
rescaled percentages ending in .5); rounding scores to 6 decimals first (that is what 001's references
store, but the live path never rounds).

## 3. Percent formatting (FR-009)

**Decision**: `formatPercent(value, locale)` in `packages/core/src/i18n/percent.ts`, without `Intl`:
1. `value` is the float32 that native passes to `NumberFormat.format(double)`, widened to double.
2. Take the shortest decimal string that round-trips the double (JavaScript `Number.prototype
   .toString` / exponent-free expansion), shift the decimal point two places right (exact decimal
   multiplication by 100, as ICU's `DecimalQuantity` does), and round to an integer half-to-even on
   that decimal string.
3. Insert the integer into the locale's percent pattern: `en` `"{n}%"`, `es` `"{n} %"` (CLDR
   `#,##0 %` with a no-break space; the display goldens confirm the exact characters). Grouping is
   never needed (values stay ≤ 100 %). Digits are ASCII in both locales; 008 extends the pattern
   table.
NaN or infinite inputs never reach the formatter: rules detect zero sums first (FR-023), and the
formatter throws on a non-finite input so a missed case fails tests instead of rendering "NaN".

**Rationale**: Android's `NumberFormat.getPercentInstance()` is ICU-backed and rounds half-even on the
shortest representation; doing the same in pure TypeScript is deterministic in Node, Hermes on
Android and Hermes on iOS. `Intl.NumberFormat` differs between Node (full ICU) and Hermes builds, and
its percent style rounds half-expand, not half-even.

**Alternatives considered**: `Intl.NumberFormat` with `roundingMode: 'halfEven'` (not supported by
every Hermes build we ship to; Node and device output could diverge); `Math.round(v * 100)` (rounds
half up, and `v * 100` in binary can move a value across .5).

**Risk, tracked**: the display goldens are recorded on the JVM under Robolectric (§5), where
`java.text.DecimalFormat` multiplies by 100 in binary and uses the JDK's digit generation rather than
ICU's. The two agree except within about 1e-13 of a .5 tie. If a recorded golden disagrees with the
ICU-style algorithm, the implement stage records the exact vector, checks which behaviour the Android
device shows (the native app on the CI emulator), and follows the device. The golden stays the gate.

## 4. Gender form selection (FR-026, FR-027, FR-037)

**Decision**:
- `ClassifierDefinition` gains `gendered: boolean` (true for Character, Character Flaws, Emotions,
  Gender).
- `isGenderedLocale(table, locale)` in the core returns true when any feminine message differs from
  its masculine pair in that locale's table (FR-037's rule, computed, not hard-coded). With the
  catalogue 003 ships (en and es, §7) the gendered locales are exactly `es`; 008's import grows the
  list mechanically.
- `LivePipeline` takes `genderedLocale: boolean`. After the classifier's models succeed on a frame,
  if `classifier.gendered && genderedLocale`:
  - for Gender, the frame's own raw GenderModel2 output (before averaging) gives the form (A-2);
  - otherwise GenderModel2 runs once on `cropFace(frame, face, classifier.primaryCropMode)` — the
    classifier's crop, not GenderModel2's own shoulders crop, exactly as native passes the same
    `ModelInput`.
  The form is `feminine` iff the stable-descending top label is `Female` (a tie gives `Female`, label
  order). It is not averaged. Otherwise the form is `masculine` and GenderModel2 does not run.
- `modelsToLoad(classifier, genderedLocale)` adds GenderModel2 to the models the live screen loads.
- The form is a plain field of `DisplayContext`, so unit tests and goldens fix it (FR-027).

**Rationale**: mirrors native `GenderClassifier` (lazy, single frame, same input), with FR-037's wider
locale list. Computing the list from the message tables keeps 003 and 008 consistent by construction.

**Alternatives considered**: averaging GenderModel2 over the window (steadier wording, but not native,
spec Assumptions); a hard-coded locale list (would drift from 008's import).

## 5. Display-text goldens: recording from the native formatter (FR-021)

**Decision**: a second recorder, `tools/golden-recorder/DisplayGoldenRecorderTest.kt`, a Robolectric
JVM unit test (the native app already runs its processor tests under Robolectric with mockk). It:
- reads `golden/display/cases.json` (path given by a system property);
- for each case sets the Robolectric locale (`RuntimeEnvironment.setQualifiers("en-rUS")` or `"es"`)
  and `Locale.setDefault` to match, so both `getString` and `NumberFormat.getPercentInstance()` use it;
- points `FaceBreakApplication.instance` at the Robolectric application (real resources);
- mocks `GenderClassifier.isMaleOrGenderNeutral()` to the case's form;
- calls the native formatter for the classifier: `AncestryClassifierProcessor
  .extractAncestryClassifications`, `AgeClassifierProcessor.extractAgeClassification`,
  `CharacterClassifierProcessor…`, `CharacterFlawsClassifierProcessor…`, `EyeColor…`, `FaceShape…`,
  `HairColor…`, `HairStyle…` (after the native `>= 0.05` filter that `FaceClassifierProcessor` applies),
  the private `FaceClassifierProcessor.extractClassifications` (by reflection) for Emotions and Gender,
  and `PhysicalFeatureClassifierProcessor.extractPhysicalFeatureClassifications` with
  `mockkObject(TfliteModels)` returning fake models that emit the case's four vectors and a
  `ClassificationTracker` with a fresh window (a single sample averages to itself);
- feeds `Category(label, score)` lists sorted the way `FaceClassifierProcessor` sorts them
  (`sortByDescending`, Emotions `take(2)`, Character `filter >= 0.01`);
- writes the raw lines per case.

`npm run golden:record-display -- --native <facebreak checkout>` clones the native checkout into a
temporary directory (`git clone --local`, so the native repository is never modified), adds the
placeholder `google-services.json` and the model files the build expects, copies the recorder into
`app/src/test/...`, runs `gradlew :app:testDebugUnitTest --tests …DisplayGoldenRecorderTest`, and
converts the output into `golden/display/<classifierId>.json`. The `record-references` workflow gains
a `display` choice that runs the same script on `ubuntu-24.04` with JDK 17 (no emulator) and uploads
the files as an artifact; this is the path the implement stage uses, because the Windows dev machine
does not build the native app.

**Rationale**: FR-021 requires the native formatter's own output. Robolectric gives real Android
resources for every locale and needs no device, and the native project already depends on it.

**Alternatives considered**: an instrumented test on the emulator (slower, needs KVM, no gain for pure
formatting); hand-writing expected lines from reading the Kotlin (the thing FR-021 exists to avoid).

## 6. Display golden cases and the suite (FR-021 to FR-024, SC-001, SC-002)

**Decision**:
- `packages/core/src/golden/display-cases.ts` builds the case list deterministically:
  - **model cases**: one per 001 model-level reference output, rendered by its classifier (the four
    feature models as Physical Features, with the other three models given a neutral vector:
    `Clear` = 1 for Headwear, Jaw and Face, `Medium Eyebrows` = 1 for Eyebrows);
  - **pipeline cases**: the same for each default-set pipeline reference row with a face, so the
    Physical Features fixtures and the GenderModel2 / HairStyleModel4 rows are covered too;
  - **synthetic cases**: generated per Appendix A branch, threshold boundary (the float32 at, just
    above and just below each constant) and table entry, including all A.7.1 and A.7.2 pairs (50)
    and all A.8.1 pairs (78), each Solo name, every Eye Color shape (1 to 4 colours, Brown/Blue trace),
    every Face Shape group and promotion, ties, all-zero and zero-sum vectors;
  - each case in `en-US`, and in `es` with `masculine` and `feminine` for gendered classifiers and
    `masculine` only for the others (native ignores the form there).
  Case IDs are stable strings (`hair-color/a72-black-white`, `character/model/character-01`, …).
- Scores are stored losslessly: each float32 is written as the shortest decimal that
  `Math.fround` maps back to the same float32 (Kotlin's `Float.toString` style), and the parser checks
  that `Math.fround(x) === x` for every stored score. The recorder parses them with
  `String.toFloat()`, which yields the same float32.
- `golden/display/<classifierId>.json` (one file per classifier, canonical JSON like 001's files,
  cases sorted by ID) holds `{ id, locale, form, vectors, nativeLines }`.
- `packages/core/src/golden/display-compare.ts` applies the only two named exceptions (FR-024):
  `D5-face-shape-slightly-space` (inserts the missing space before `(` in native's `Slightly:` line)
  and `D6-empty-or-non-finite` (native `[]`, or any line containing `NaN`, `∞` or `�`, is
  expected as the FR-023 line). Each exception is unit-tested to fire only on its own pattern, and
  the report lists how many cases each one touched.
- `tests/golden/display.test.ts` (Jest, Node, no device) replays every case through the classifier's
  rule with the case's locale messages and form and compares line arrays. A mismatch message names
  classifier, case ID, locale, form, the vectors and the first differing line (FR-022). It runs in
  `npm test`, so it is part of the verify gate's `unit` check and CI.
- Two further tests guard the goldens themselves: every model-level and default-set pipeline
  reference has a case with the same scores (stale goldens fail when 001 references are re-recorded),
  and every A.7.1, A.7.2 and A.8.1 table entry and every A.10 label appears in at least one case's
  expected output (SC-002 coverage of the goldens).

**Rationale**: one deterministic generator feeds both the recorder and the tests, so the cases cannot
drift from what was recorded. Lossless float32 storage makes boundary cases replay exactly, which 001's
6-decimal rounding would not.

**Alternatives considered**: one file for all classifiers (a several-thousand-line diff on any
re-record); storing float bit patterns as hex (lossless but not reviewable).

## 7. Strings for the display rules (FR-011, FR-028)

**Decision**: 003 adds every string the display rules need to the `MessageKey` catalogue, keyed
`result.<native resource name>` (for example `result.character_kind_masculine`,
`result.haircolor_strawberry_blond`, `result.apparent_age`, `result.classification_unknown`), plus the
eleven `classifier.*` names and the two framing lines. English values are imported from the native
`values/strings.xml` (identical to `values-en-rUS` for these keys, checked) and Spanish values from
`values-es/strings.xml`, by `npm run i18n:import-display -- --native <path>`, which writes
`packages/core/src/i18n/en-results.ts` and `es-results.ts` deterministically. Native escapes (`\'`,
`\"`, `\n`, entities) are decoded. The framing lines are new English text (FR-029, FR-030) with no
native translation; in `es` they fall back to English until 008. `createMessages(table, fallback)`
gains a fallback table. 002's existing keys (`age.apparent` …) are replaced by the imported
`result.*` keys with the same English text.

**Rationale**: the en and es display goldens need exactly the native strings; a mechanical import
keeps them byte-identical and gives 008 a traceable key mapping (008 FR-006) to extend to 49 locales.

**Alternatives considered**: typing the ~300 strings by hand (error-prone, unreviewable against
native); importing all 49 locales now (that is 008's scope, with its own checks).

## 8. Catalogue, tiers and the premium marker (FR-001 to FR-005, D2)

**Decision**: `CATALOGUE` (11 entries, native order) replaces `CATALOGUE_002`. IDs: `ancestry`, `age`,
`character`, `character-flaws`, `emotions`, `eye-color`, `face-shape`, `gender`, `hair-color`,
`hair-style`, `physical-features`. Each has `tier: 'free' | 'premium'`. `premiumEntitlements(status)`
implements `Entitlements` from an `EntitlementStatus` source (`free` | `pending` | `premium`):
premium-tier IDs are locked unless the status is `premium`. 006 supplies the real status source; 003
ships a constant `free` source in production (premium cannot be bought until 006) and a launch
argument in test builds. `PickerEntry` drops the `"* "` prefix and gains `premium: boolean` (show the
marker); `accessibilityLabel` is `"<name>, premium"` using `picker.premium` (replacing 002's
`picker.locked` "locked, premium"). The picker renders `MaterialCommunityIcons` `crown` (already in
`@expo/vector-icons`) after the name, hidden from screen readers since the label carries it.

**Rationale**: FR-003/D2; the native crown art is a raster used on the Premium screen and status icon,
which 006 owns; the vector crown matches it in meaning and scales with text.

**Alternatives considered**: a text badge "Premium" (wider than the picker sheet allows in long
locales); keeping `"* "` (rejected by D2).

## 9. Selection persistence (FR-033 to FR-035, FR-039, D1)

**Decision**:
- Core port `PreferenceStore { read(key): Promise<string | null>; write(key, value): Promise<void> }`
  and `MemoryPreferenceStore` for tests, in `packages/core/src/preferences/`.
- Core `SelectionController` (pure, no timers): `start(saved, catalogue, entitlements)` gives the
  launch selection (FR-034, FR-035) and remembers a pending saved premium ID; `userChose(id)` returns
  what to select, whether to open premium and whether to save; `entitlementsChanged()` applies the
  pending ID if the user has not chosen since launch (FR-035 AC3); `entitlementLost()` (for 006
  FR-010) selects Age without saving (FR-039). Read failures are treated as "no value"; write failures
  are swallowed and the in-memory selection stands (FR-034, A-4).
- Adapter `src/adapters/storage/file-preferences.ts`: one JSON file `preferences.json` in
  `Paths.document` via `expo-file-system` (already a dependency), read once at startup, written on
  each change. 007 adds its settings to the same store.
- The live screen waits for the read (a few ms) before creating the pipeline, so the first result is
  already the saved classifier's.

**Rationale**: no new native dependency; a single small file is enough for a handful of keys, is
cleared by "clear data" and by Maestro `clearState`, and never leaves the device (FR-033).

**Alternatives considered**: `@react-native-async-storage/async-storage` (a new native module for
one key); `expo-sqlite/kv-store` (heavier); `expo-secure-store` (not meant for preferences).

## 10. Entertainment framing (FR-029 to FR-032, FR-040)

**Decision**: `framingLines(classifierId, hasLines)` in the core returns `[]`, `[entertainment]` or
`[entertainment, ancestry]`. A `ResultFraming` component renders them under `ResultText` on the live
screen (and later 004's still screen), smaller and dimmer than the results, testIDs
`framing-entertainment` and `framing-ancestry`, each its own accessible text element, outside
`live-result` so they are not part of result announcements (FR-040). The strings are
`framing.entertainment` and `framing.ancestry`; 005, 006 and 007 must use these keys (FR-032).

**Rationale**: keeping the rule in the core lets 004 and 005 reuse it; separate elements keep 002's
announcement text unchanged.

**Alternatives considered**: appending the lines to the result lines (would be announced on every
change and counted as results).

## 11. End-to-end flows (Principle V, SC-004 to SC-007)

**Decision**: five new Maestro flows (see contracts/test-launch.md), all on the fake source:
`classifiers-free.yaml` (US1, US4 without Ancestry, SC-004 per free classifier), `classifiers-parity.yaml`
(US2: exact expected first lines), `classifiers-premium.yaml` (US3, US4, SC-004 for the premium ones, SC-005, SC-007),
`classifier-persistence.yaml` (US5, SC-006) and `classifiers-spanish.yaml` (US6). Expected first lines
in the parity and Spanish flows are not typed by hand: `npm run golden:e2e-lines` renders the
classifier's rule on each e2e-stable fixture's recorded pipeline scores (in every reference set) and
prints the lines that are identical in all sets; a repo test (`tests/repo/e2e-flows.test.ts`) checks
the flows assert exactly those. New test launch arguments `entitlement` and `locale`.

**Rationale**: SC-004 and the Maestro scenarios of every story; computed expectations keep flows and
goldens consistent and survive re-recording.

**Alternatives considered**: one flow for everything (exceeds the 3-minute Android per-flow budget);
pattern-only assertions everywhere (would not prove parity, US2).

## 12. Testing strategy summary

- Core Jest: table-driven tests per rule (every branch, boundary in both directions, every table
  entry: SC-002), `formatPercent` (half-even, ties, es pattern, non-finite throws), gender-form
  selection, `isGenderedLocale`, catalogue shape (order, tiers, crops equal `CROP_MODES`, FR-006),
  `MODEL_LABELS` equal to `golden/models.lock.json` (repo test), picker entries, entitlements,
  `SelectionController`, `framingLines`, pipeline gender-form behaviour (runs or not, reuse for
  Gender, crop used, failure handling), display golden comparator and exceptions.
- Jest (tests project): display golden suite; golden coverage guards.
- App Jest: picker marker and labels, framing component, preferences adapter with a mocked
  `expo-file-system`, live session restoring the selection.
- Existing 001 model and pipeline goldens unchanged and still gating (FR-025, SC-003).
- Maestro: the five flows above on Android and iOS in CI.

## Assumptions

- **A-1 Gendered locales follow FR-037, not "Spanish only"** (FR-026, User Story 6). FR-026 and
  User Story 6 still said "Spanish" after the maintainer's 2026-11-25 cross-spec decision (FR-037,
  008 FR-021) widened the feminine form to every locale whose feminine strings differ. FR-037 is the
  later, explicit decision, so FR-026 and User Story 6 were reworded to defer to it.
- **A-2 Gender classifier reuses its own frame output for the wording form** (FR-026). Native
  (`GenderClassifier.kt`) lazily runs GenderModel2 a second time on the same `ModelInput`; the input
  is identical, so the unaveraged output is identical. Reusing it avoids a redundant inference with
  no visible change.
- **A-3 Premium marker announcement** (FR-003, 002 FR-028). The spoken "premium" label satisfies
  002's "announced as locked"; no extra "locked" word, to avoid a double announcement.
- **A-4 Saved-selection read or write failure** (FR-034). Unreadable means Age; a failed save is
  silent and the session keeps the choice. Native never persisted the selection, so there is no
  native error behaviour to match.
- **A-5 Production language stays English until 008.** 003 imports en and es result strings so the
  display goldens can run in both, and the gendered-locale logic works for any locale, but the
  production app keeps using English (002's behaviour) until 008 adds locale resolution and the full
  catalogue. A Spanish UI with English buttons would be worse than English throughout. Test builds
  choose the locale with the `locale` launch argument (US6 flow).
- **A-6 FR-037's core-generated feminine goldens for other locales are produced by 008.** In 003 the
  only gendered locale is `es`, which has native-recorded goldens in both forms. 003 ships the
  generator (`displayGoldenCases` with a locale parameter and the rule functions) so 008 can produce
  and review the other 36 locales' goldens when their strings exist. No feminine output outside `es`
  can be shown before then, so nothing goes unchecked.
- **A-7 Entitlement before 006.** Production uses a constant `free` status, so Ancestry and Character
  Flaws are marked and locked, and choosing one keeps the selection and calls the premium entry point
  if one exists (none in production until 006). No release happens before 006, so no user sees an
  unlockable lock. Test builds set `entitlement=free|pending|premium`. The US3 flow asserts the test
  premium double's request counter (as 002's `live-controls` does) instead of "the Premium screen
  appears"; 006 changes that step to its screen.
- **A-8 FR-035 AC3 (entitlement confirmed later in the launch) is proven in core unit tests and an app
  Jest test with a changing status source**, not in Maestro: before 006 nothing can change the status
  mid-launch on a device. 006's flows add the device check.
- **A-9 Gender-form inference failure.** If the extra GenderModel2 run fails on a frame, the frame is
  treated like any other classification failure (dropped; 002's analysis-error rule after a whole
  window). Showing masculine text silently would hide a broken model.
- **A-10 Averaging in float32.** Native's `ClassificationTracker` averages in `Float`. 002's
  `AveragingWindow` averages in double. 003 changes it to accumulate and divide with `Math.fround`, so
  live results equal native's for the same samples (FR-009 "same single-precision arithmetic"). Single
  frames are unaffected, so no golden changes.
- **A-11 (superseded by A-21) "Trace of " in Hair Color is not translated**, because native passes the literal English
  prefix for the inner levels (`HairColorClassifierProcessor.addClassificationForRemainingColors`)
  and translates only "Touch of ". The rewrite reproduces this; the es goldens record it. Fixing it is
  a wording change for 008 with its own spec amendment, not a silent deviation (FR-024).
- **A-12 Physical Features model cases use neutral vectors for the other three models.** 001 fixtures
  record one feature model each, so FR-021's "combine where available" falls back to synthetic
  vectors that keep nothing (`Clear` = 1, or `Medium Eyebrows` = 1 for Eyebrows). The synthetic set
  separately covers real combinations, ties across models and the "No physical features" line.
- **A-13 e2e expectations where no stable fixture exists.** CharacterFlawsModel3 has no pipeline
  fixture with a top-label margin above 0.02 in every reference set, and Physical Features has no
  fixture with references for all four models. Their flow steps assert the line pattern of Appendix A
  (`.+ \(\d+%\)`, or "No physical features detected") instead of an exact first line. Every other
  classifier asserts the exact computed first line on at least one fixture.
- **A-14 Picker crown icon.** `MaterialCommunityIcons` `crown` from `@expo/vector-icons` stands in for
  the native crown raster (D2 says "matching the app's crown art": same symbol). 006 may swap in the
  raster when it brings the Premium screen art.
- **A-15 No new dependency.** Persistence uses `expo-file-system` (present); the crown uses
  `@expo/vector-icons` (present); the recorder uses the native app's own Robolectric and mockk. Pinned
  versions in `package.json` are unchanged.
- **A-16 Display recording runs in CI** (this iteration recorded locally: A-23). The native app does not build on the Windows dev machine
  without a Play-services config, so the implement stage runs `record-references` with `set=display`
  (manual dispatch, read-only native checkout, artifact only) and commits the downloaded
  `golden/display/*.json`. The local command exists for a maintainer with an Android toolchain.
- **A-17 Picker spoken label for a selected premium entry.** For a non-entitled user the selected
  entry can never be premium (choosing it is refused), so the picker button label stays
  `"Classifier, <name>"`; locked entries in the list read `"<name>, premium"`.
- **A-18 Saved IDs.** The stored value is the classifier ID string (`hair-color`), under the key
  `selectedClassifier`. Test catalogue IDs (`test-top-label`) are stored the same way and fall back to
  Age under the default catalogue (FR-034 "unrecognized").
- **A-19 The implement stage may push the feature branch to record display goldens** (tasks stage; not used: the implement stage may not push, A-23).
  `gh workflow run record-references.yml --ref 003-all-classifiers -f set=display` runs the workflow
  as it stands on that ref, so the branch with the `display` job, the recorder and `cases.json` must
  be on GitHub first. Recording is the only way to obtain native-formatter output (A-16), and the
  display suite cannot pass without it, so the implement stage pushes `003-all-classifiers` (never
  `main`, never force) for that run and keeps to one watcher polling no more often than every 2
  minutes. Nothing is merged; the pipeline's PR, CI and Merge stages are unchanged.
- **A-20 Display goldens and e2e expectations are recorded before the replay suite is required to
  pass** (tasks stage). The case generator, recorder and workflow (tasks T054-T068) need no rule
  code, so recording starts in parallel with the rule work of User Story 1; the replay suite then
  gates the rules. e2e expected first lines are committed as `e2e/flows/expected-lines.json`, written
  by `golden:e2e-lines`, so the repo test can check the flows against a file instead of re-running
  the script inside every flow check.
- **A-21 Hair Color's "Trace of" prefix is translated; corrects A-11** (implement stage). Recording
  the native formatter under Robolectric showed that both prefixes come from resources: es renders
  "Rastro de " and "Un toque de" (the es "Touch of" string has no trailing space, so native shows
  "Un toque deNegro"). The rules reproduce exactly what native renders, including the missing space;
  fixing the es string is a wording change for 008 with its own spec amendment (FR-024). The recorded
  goldens are the authority, so A-11's description of native behaviour is superseded.
- **A-22 The display golden tests run in the Jest `tooling` project**, not `golden` (implement
  stage). `tests/golden/display*.test.ts` need no device, model or fixture image, so they run in
  every `npm run verify:fast` and in the CI gate; the `golden` project keeps the device-only input
  parity test. `jest.config.ts` routes them with ignore patterns; `--selectProjects golden
  --listTests` lists only `input-parity.test.ts`.
- **A-23 Display goldens were recorded locally, not in CI; supersedes A-16 and A-19 for this
  iteration** (implement stage). The workflow forbids the implement stage to push, so
  `gh workflow run ... --ref 003-all-classifiers` was not possible. The native app does run under
  Robolectric on the dev machine with JDK 17 (the Gradle-provisioned Temurin 17, set as JAVA_HOME
  for the one process only) and the local Android SDK. `golden:record-display` clones the native
  checkout (`git clone --local`; the source is shallow, so git falls back to a normal clone) into a
  temp directory, writes a placeholder `google-services.json`, copies the models, sets
  `unitTests.includeAndroidResources = true` in the clone's `app/build.gradle` and runs the recorder
  with `@Config(sdk = [34])` (the merged manifest targets 36, which Robolectric 4.11.1 does not
  support). The native checkout was unchanged afterwards (`git status` clean). The CI `display` job
  (record-references.yml) does the same on ubuntu-24.04 for future re-recording.
- **A-24 Crown accessibility** (FR-003). The crown icon is `importantForAccessibility="no"` and
  `accessibilityElementsHidden` so screen readers read only the row label `"<name>, premium"`. As a
  result XCUITest cannot see the crown's testID, so the Maestro crown assertions run only on Android
  (`runFlow when platform: Android`); on iOS the flow still checks the premium behaviour (Age kept,
  `premium-requests` counted). Unit tests check the crown with `includeHiddenElements` and the
  `"<name>, premium"` label.
- **A-25 e2e prefix lines when percentages differ between reference sets** (implement stage). For
  several classifiers no fixture gives the same first line in every reference set (default,
  x86_64, arm64, iOS) because the percentages differ by a point. `golden:e2e-lines` then uses the
  text up to and including the first `" ("` when that is the same in every set (`exact: false`),
  and the flows assert `<name>. <prefix>.*`. Face Shape joins Character Flaws and Physical Features
  as pattern-only (no fixture with a stable label prefix). The exact lines (Age, Eye Color, Hair
  Color, Hair Style, Spanish male Gender) are asserted whole.
- **A-26 One crop per frame for every model of a classifier** (FR-008). The pipeline crops with the
  classifier's primary crop mode and runs every model (Physical Features' four, and GenderModel2 for
  the wording form) on that one tensor, as native's `FaceProcessor` does per classifier; the 001
  golden runner still crops each model with its own 001 crop, so model and pipeline goldens are
  unchanged (FR-025).
- **A-27 Smaller implementation choices.** `PickerEntry.premium` is true only for a premium-tier
  classifier the status does not entitle; `createMessages` falls back to the key for a missing
  string (never seen in tests: every key exists in en and es); a stored float32 score in the display
  files must be the shortest decimal that round-trips to its float32 (`formatFloat32`), so cases are
  byte-stable; the test build's `catalogue=default` uses the same catalogue and entitlement source as
  production with the launch argument's status; the live screen processes no frame and loads no model
  until the saved selection is read (`ready`), so a saved Emotions never shows Age first;
  Physical Features never names its dropped labels (Clear, Medium Eyebrows, No Eyebrows), and the
  coverage test excludes exactly those from the "every label appears" check.
- **A-28 Production stub tests live next to the stubs.** `tests/repo/testing-stubs.test.ts` checks
  that every stub has the same exports; the behaviour of the new stubs (`test-locale` returns `en`,
  `test-entitlement` reports `free`) is tested in `src/testing-stub/*.test.ts` like the 001 stubs,
  because the tooling project cannot import TypeScript modules dynamically.

- **A-29 SC-004 for the premium classifiers is proven in `classifiers-premium.yaml`** (review
  finding). SC-004 covers all eleven classifiers, so step 3 (`entitlement: premium`) waits at most
  2000 ms for the Ancestry result and, after Gender, selects Character Flaws and waits at most
  2000 ms for its result (with `premium-requests` still `0` and only the entertainment framing line).
  `classifiers-free.yaml` keeps the eight non-Age free classifiers; Age is the launch result. The
  parity flows keep their 10 s waits because they prove first-line parity, not timing. A repo test
  (`tests/repo/e2e-flows.test.ts`) checks the two premium waits stay within 2 s.

- **A-30 `classifiers-free.yaml` is split in two, and its launch Age wait is 10 s** (CI finding,
  run 50355622411). On the CI emulator each picker tap takes about 10 s (Maestro waits for the
  screen to settle while the fake camera keeps updating it), so the eight classifiers did not fit the
  3-minute Android flow budget and the flow timed out. As the contract already allows for
  `classifiers-parity.yaml`, the flow is split: `classifiers-free.yaml` has Character to Face Shape,
  `classifiers-free-2.yaml` has Gender to Physical Features; each starts with `clearState`, checks the
  Age pattern and framing, and keeps every per-classifier wait at 2000 ms (SC-004 unchanged). The
  first Age wait after the main screen appears was 5 s and failed once while the result was on screen
  (first-result-ms 2541 plus slow hierarchy dumps); the contract sets no limit for the launch result,
  so it now uses the parity flows' 10 s. The same applies to the three launch Age waits in
  `classifiers-premium.yaml` (they also failed at 5 s with the result on screen); the 5 s launch
  bound of 002 SC-001 stays in `live-age.yaml`, which is where it is proven.

- **A-31 The Spanish fixtures need a clear GenderModel2 margin; the feminine line may be Emotions'**
  (CI finding, run 50355622411). `classifiers-spanish.yaml` used character/pipeline-02, whose
  GenderModel2 Female score is 0.55 / 0.64 / 0.71 in the default / x86_64 / iOS sets: above the 0.02
  e2e margin, but the live screen detects faces in fast mode (native parity) while the references are
  accurate-mode stills, and the slightly different box read it as "Masculino (57 %)" on the emulator.
  The spec asks for fixtures "chosen so the top result has a clear margin", so `golden:e2e-lines` now
  only picks Spanish fixtures whose GenderModel2 margin is above 0.5 in every set. The only fixtures
  with Character references (character/pipeline-01, -02) do not qualify, so the feminine-line check
  falls back to the next gendered classifier with a stable line: Emotions on emotions/pipeline-01
  (Female 0.95 in every set) → "Enojada (". It proves the same thing (a gendered classifier's line takes
  the feminine form chosen by GenderModel2). The Spanish Gender lines are asserted as "Femenina (" and
  "Masculino (" as the contract states; the earlier exact "Masculino (93 %)" is dropped because live
  percentages can differ from the stills' by a point (percentages stay covered by the parity flows'
  patterns and the golden display tests).

## Delegated reviews

### User-facing wording (plan stage, 2026-12-18)

- **Reviewed**: the entertainment line "Just for fun! FaceBreak is astonishingly confident and not
  remotely scientific." and the Ancestry line "A guess from a face, not a DNA test." (FR-029, FR-030);
  the spoken premium label "premium" (FR-003).
- **Checked**: they keep the native mock-confident voice ("astonishingly accurate analysis"), say
  "just for fun" and "not a DNA test" as the spec's Assumptions require, are under 80 characters so
  they fit two lines on a 360 dp phone at the default font scale, and contain no claim about
  accuracy that could read as a real assessment.
- **Decided**: keep the spec's English text unchanged.

### Imported result strings (implement stage, 2026-12-18; T018)

- **Reviewed**: `packages/core/src/i18n/en-results.ts` and `es-results.ts` written by
  `i18n:import-display` from native commit 21efe0f.
- **Checked**: all 334 names exist in both `values` and `values-en-rUS` with equal text; none is
  missing in es; 45 masculine/feminine pairs, 11 of them identical in es; 21 keys sampled by hand
  against the XML (escapes such as `\'` decoded, the trailing space of "Touch of " kept); a second
  import run produces byte-identical files (quickstart §3).
- **Decided**: commit the import as generated; no hand edits.

### Recorded display goldens (implement stage, 2026-12-18; T068)

- **Reviewed**: `golden/display/*.json` for the 11 classifiers (1,857 outputs), recorded from native
  commit 21efe0f with JDK 17.0.21.1 under Robolectric (A-23).
- **Checked**: the outputs are one-to-one with `cases.json` (display-coverage test); 5 outputs per
  classifier spot-checked against Appendix A and the native strings (for example Age
  "Apparent age: 80", Ancestry es "Polinesia (100 %)", Eye Color "Blue-Green (85%/15%)", Hair Style
  "Curly Pixie (67% Pixie / 33% Curly)", Gender es feminine "Masculina (75 %)", Physical Features es
  "No se detectaron características físicas"); the es percent pattern uses a no-break space; the D5
  ("Slightly:" without a space before the bracket) and D6 exceptions apply to 34 and 22 lines, all in
  the classifiers the rules predict; no output records an error.
- **Decided**: commit the recording; the TypeScript rules match all of it (Validation log).

### e2e fixture choices (implement stage, 2026-12-18; T075, T117)

- **Reviewed**: `e2e/flows/expected-lines.json` from `golden:e2e-lines`.
- **Checked**: each fixture is e2e-stable (`golden:e2e-fixtures` rule) and its first line, or its
  label prefix (A-25), is the same in every reference set; the Spanish female fixture
  (character/pipeline-02) is Female in every set and gives the feminine "Femenina (" and "Creativa ("
  lines; the male fixture (age/pipeline-03) gives "Masculino (93 %)" in every set.
- **Decided**: use these fixtures; Character Flaws, Face Shape and Physical Features assert the
  Appendix A pattern only (A-13, A-25).

## Validation log

- **Display goldens (T069, T070)**: `npx jest tests/golden/display` passes for all 11 classifiers;
  exceptions applied: D5 34 lines, D6 22 lines. Coverage: every reference row with a face has a case,
  `cases.json` is fresh, every Appendix A.7.1, A.7.2, A.8.1 and A.10 name appears.
- **Mutation check (T072)**: changing `0.0625` to `0.06` in `rules/ancestry.ts` made the suite fail
  with "2 of 90 ancestry cases differ", naming `ancestry/synthetic/keep-0_0625-below`, locales en-US
  and es, form masculine, the vectors (`Central and South America=0.062499996 China=0.6 …`) and
  "line 0: expected "China (64%)" got "China (60%)"". Reverted; the suite passes again.
- **FR-025/SC-003 (T073)**: `git diff --stat main -- golden/references golden/models.lock.json` is
  empty; `src/testing/golden-runner.ts` has no content change.
- **verify:fast**: typecheck, lint, core-boundary, unit (all Jest projects but `golden`),
  release-guard (listing `test-entitlement` and `test-locale`) and golden-preflight pass; secrets is
  not run locally (gitleaks not installed; CI runs it). `golden:display-cases --check`,
  `golden:e2e-lines --check` and an `i18n:import-display` re-run show no diff.
- **SC-001, SC-002**: met by the display suite. **SC-003**: met (T073). **SC-004 to SC-007** and flow
  timings: device flows run in CI (T123); not measured in the implement stage.
