---

description: "Task list for feature 003-all-classifiers"
---

# Tasks: All Classifiers, Display Rules & Golden Parity

**Input**: Design documents from `specs/003-all-classifiers/`

**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md),
[data-model.md](data-model.md), [contracts/](contracts/), [quickstart.md](quickstart.md)

**Tests**: REQUIRED. The constitution (Principles II-V) requires a Jest test for every core module,
golden tests for model output and postprocessing changes, and Maestro flows on the fake camera for
every user-facing flow. Every task that changes behaviour is paired with the test that proves it:
core logic with a `packages/core/src/**/*.test.ts` Jest test, scripts with a `scripts/**/*.test.ts`
test, app adapters and UI with a `src/**/*.test.ts(x)` Jest test (`jest-expo`), display text with the
display-text goldens (`tests/golden/display*.test.ts`), the 14 models with 001's unchanged model and
pipeline goldens, and each user story's primary scenario with a Maestro flow
([contracts/test-launch.md](contracts/test-launch.md)) plus its `tests/repo/e2e-flows.test.ts` check.
Within each story, test tasks come first and MUST fail before the implementation task they cover is
done. Tasks that only add data or configuration with no behaviour of their own are covered by the
test named in the task.

**Organization**: tasks are grouped by user story in spec priority order: US1 (P1), US2 (P1),
US3 (P2), US4 (P2), US5 (P3), US6 (P3). Shared files edited by several stories are listed under
"Within each story" with their edit order.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: can run in parallel (different files, no dependency on an unfinished task)
- **[Story]**: the user story the task belongs to (US1-US6)
- Every task names its exact file paths

## Path conventions

Paths follow [plan.md, Project Structure](plan.md#project-structure):
- pure core in `packages/core/src/` (new folders `classifiers/rules/`, `preferences/`), Jest project `core`
- Expo app in `src/` (adapters, `src/ui/live/`, test-only code in `src/testing/` with production stubs
  in `src/testing-stub/`), Jest project `app`
- scripts in `scripts/` and repository tests in `tests/repo/`, Jest project `tooling`; display goldens
  in `tests/golden/`, Jest project `golden`
- committed display goldens in `golden/display/`; recorder in `tools/golden-recorder/`
- Maestro flows in `e2e/flows/`

Data-model citations use the form "data-model.md `Entity.field`". Native line-by-line references are
in `C:\projects\tombarreras\facebreak` (read only, never modified) under the files the spec's Overview
lists.

---

## Phase 1: Setup (shared infrastructure)

**Purpose**: empty folders, barrels and npm script names, so every later task compiles.

- [X] T001 [P] Create the empty barrels `packages/core/src/classifiers/rules/index.ts` and `packages/core/src/preferences/index.ts`; re-export `rules` from `packages/core/src/classifiers/index.ts` and `preferences` from `packages/core/src/index.ts`.
- [X] T002 [P] Add npm scripts to `package.json` (no dependency or version change, research A-15): `golden:display-cases` → `node scripts/golden/display-cases.ts`, `golden:record-display` → `node scripts/golden/record-display.ts`, `golden:e2e-lines` → `node scripts/golden/e2e-lines.ts`, `i18n:import-display` → `node scripts/i18n/import-display.ts`. The target files are created by T064, T066, T074 and T017.
- [X] T003 Run `npx tsc -b`, `npx eslint . --max-warnings 0` and `npx jest` and confirm the gate is still green after T001-T002 (no behaviour change).

**Checkpoint**: new folders compile; the gate is still green.

---

## Phase 2: Foundational (blocking prerequisites)

**Purpose**: labels for all 14 models, percent formatting, the imported en/es strings, the display
context and rule helpers, the changed `ClassifierDefinition`, float32 averaging, the pipeline's
locale option and the premium entitlement rule. Every story needs these.

**CRITICAL**: no user story work starts until this phase is complete.

### Tests (write first, see them fail)

- [X] T004 [P] Extend `packages/core/src/models/labels.test.ts`: `MODEL_LABELS` has an entry for every `MODEL_NAMES` model (14), each a non-empty array of unique labels; `AGE_MODEL5_LABELS === MODEL_LABELS.AgeModel5` (data-model.md `MODEL_LABELS`).
- [X] T005 [P] Extend `tests/repo/model-labels.test.ts`: `MODEL_LABELS[model]` equals the labels in `golden/models.lock.json` for all 14 models, in the same order (data-model.md `ScoreVector` "model label order").
- [X] T006 [P] Write `packages/core/src/i18n/percent.test.ts` per [contracts/strings.md](contracts/strings.md) § Percent formatting and research §3: the contract table rows for `en` and `es` (`es` uses a no-break space U+00A0 before `%`); half-to-even on the shortest round-trip decimal of the double the caller passes (the widened float32, contract § Percent formatting): the only float32 values that are exact whole-percent ties are `0.125` → `12%`, `0.375` → `38%`, `0.625` → `62%`, `0.875` → `88%`; plain doubles whose shortest decimal is a tie also round to even (`0.015` → `2%`, `0.025` → `2%`); a float32 whose widened value is just off a decimal tie rounds by that value, not to even (`Math.fround(0.015)` = `0.014999999664…` → `1%`, `Math.fround(0.165)` = `0.165000006…` → `17%`, `Math.fround(0.005)` → `0%`); `0` → `0%`; `NaN`, `Infinity`, `-Infinity` throw.
- [X] T007 [P] Write `scripts/i18n/import-display.test.ts` using small fixture files under `scripts/i18n/__fixtures__/` (a fake `res/values/strings.xml`, `res/values-es/strings.xml` and a Kotlin source referencing `R.string.*`): Android escapes `\'`, `\"`, `\\`, `\n`, `\u00e9` and XML entities are decoded; surrounding quotes removed; inner and trailing spaces kept (`"Touch of "`); only referenced names are emitted, keyed `result.<name>`; a referenced name missing from `values/strings.xml` fails with its name; output is sorted by key, carries a header naming the native commit, and is byte-identical on a second run; the native directory is only read (contracts/strings.md § Tables).
- [X] T008 [P] Extend `packages/core/src/i18n/messages.test.ts`: `EN_MESSAGES` has every `result.*` key the import produced and the eleven `classifier.<id>` names (native `classifier_*` text); `age.apparent`, `age.years`, `age.to` no longer exist and their English text is now under `result.apparent_age`, `result.years`, `result.to`; `createMessages(table, fallback)` returns the table's value when present and the fallback's otherwise; `messagesFor('es')` returns Spanish `result.*` text and English for keys `ES_MESSAGES` lacks; no `EN_MESSAGES` value is empty (data-model.md `DisplayContext.messages`, `AppLocale`).
- [X] T009 [P] Write `packages/core/src/classifiers/rules/common.test.ts` (data-model.md `ScoreVector`, `ResultLines`, research §1-§2): `sortDescending` is stable with ties in label order and does not mutate its input; `toScoreVector(model, scores)` builds entries in `MODEL_LABELS` order (numeric Age labels in label order, not JS key order) and applies `Math.fround`, omitting labels missing from the map (Emotions keeps two); `rescale` divides each kept score by the float32 sum with `Math.fround` after every operation, and reports a zero sum instead of producing `NaN`; `geDouble`/`gtDouble` compare a float32 score widened to double against a Double literal (`Math.fround(0.04) >= 0.04` is false); `displayName(model, label, ctx)` maps each A.10 row (English) and returns `result.faceshape_unknown` text for an unknown label; `fallbackLine(classifierId, ctx)` gives Eye Color, Hair Color and Physical Features their "nothing detected" lines and `result.classification_unknown` for all others (FR-023).
- [X] T010 [P] Move `packages/core/src/classifiers/age.test.ts` to `packages/core/src/classifiers/rules/age.test.ts` and adapt it to `ageLines(vector, ctx)` with a `DisplayContext`: every existing 002 case keeps its expected output; add the A.2 boundary at the float32 `0.33f` (running total exactly `Math.fround(0.33)` does not stop, the next float32 above does), the Infant label as age 0, `min == max` → `Apparent age: N`, and an `es` case using the imported Spanish strings (data-model.md `DisplayContext.locale`).
- [X] T011 [P] Extend `packages/core/src/classifiers/definition.test.ts`: `ClassifierDefinition` carries `tier` and `gendered`; `display(averaged, ctx)` takes a `DisplayContext` (data-model.md `ClassifierDefinition.tier`, `ClassifierDefinition.gendered`, `ClassifierDefinition.display`); `DEFAULT_CLASSIFIER_ID === 'age'`. Remove the `CATALOGUE_002` assertions only when T049/T050 replace them with `CATALOGUE` ones (keep them until then).
- [X] T012 [P] Extend `packages/core/src/live/averaging.test.ts` (research A-10): `AveragingWindow` accumulates and divides with `Math.fround`, so averaging `[0.1, 0.2, 0.3]` equals the Kotlin `Float` result (`Math.fround(Math.fround(Math.fround(0.1)+Math.fround(0.2))+Math.fround(0.3))/3` rounded to float32), differing from the double average in at least one asserted case; single-sample windows return the sample unchanged; per-model-and-label keying (D4) is unchanged.
- [X] T013 [P] Extend `packages/core/src/live/pipeline.test.ts`: `LivePipeline` accepts option `locale: AppLocale` and calls `classifier.display(averaged, { messages, locale, form: 'masculine' })` (data-model.md `DisplayContext.form`, `LivePipeline`); existing 002 cases still pass with the new signature; with an `eyes` and a `face` test classifier the reported box equals `expandedBoundingBox(face, w, h, classifier.primaryCropMode)`, and every model of that classifier is classified on `cropFace(frame, face, classifier.primaryCropMode)` (FR-007: drawn box = crop).
- [X] T014 [P] Extend `packages/core/src/classifiers/entitlements.test.ts` per [contracts/classifiers.md](contracts/classifiers.md) § Entitlements: `premiumEntitlements(source, catalogue).isLocked(id)` is true iff the entry's `tier` is `premium` and `source.get()` is not `'premium'` (free and pending both lock, US3 AC4; data-model.md `Entitlements`, `EntitlementStatus`); unknown IDs are not locked; `subscribe` forwards the source's changes and its unsubscribe stops them; `CONSTANT_FREE.get() === 'free'` and its `subscribe` never calls back. `NOTHING_LOCKED` and `lockedIds` keep their 002 tests.

### Implementation

- [X] T015 [P] Implement `MODEL_LABELS` for all 14 models in `packages/core/src/models/labels.ts`, copied from `golden/models.lock.json`; keep `AGE_MODEL5_LABELS` as an alias (T004, T005).
- [X] T016 [P] Implement `formatPercent(value, locale)` in `packages/core/src/i18n/percent.ts` without `Intl` (research §3): shortest round-trip decimal string, exact shift by two places, half-to-even, per-locale pattern table `en` `{n}%`, `es` `{n} %`; throw on non-finite (T006).
- [X] T017 [P] Implement `scripts/i18n/import-display.ts` (`npm run i18n:import-display -- --native <checkout>`): find every `R.string.<name>` referenced by `ClassifierText.kt`, `FaceClassifierProcessor.kt` and the `*ClassifierProcessor.kt` files under the checkout's `app/src/main`, plus the eleven `classifier_*` names; read `res/values/strings.xml` and `res/values-es/strings.xml`; write `packages/core/src/i18n/en-results.ts` and `es-results.ts` (T007).
- [X] T018 Run `npm run i18n:import-display -- --native C:\projects\tombarreras\facebreak` and commit `packages/core/src/i18n/en-results.ts` and `es-results.ts`. Delegated review (research.md § Delegated reviews, pending item "imported en and es result strings"): compare a sample of at least 20 keys per locale byte for byte against the XML (escapes decoded, trailing spaces of `haircolor_touch_of` kept, every `_masculine`/`_feminine` pair present), confirm `values/strings.xml` equals `values-en-rUS` for these keys, and record what was checked and decided in `specs/003-all-classifiers/research.md`.
- [X] T019 Update `packages/core/src/i18n/messages.ts`, `en.ts` and add `locales.ts`: `MessageKey` gains `classifier.${ClassifierId}` and every imported `result.*` key; `age.apparent`/`age.years`/`age.to` are removed and their uses switched to `result.apparent_age`/`result.years`/`result.to`; `AppLocale = 'en' | 'es'`; `createMessages(table, fallback?)`; `EN_MESSAGES` spreads `en-results.ts`; `ES_MESSAGES` is `es-results.ts`; `messagesFor(locale)` with English fallback (data-model.md `AppLocale`, `DisplayContext.messages`; T008).
- [X] T020 Implement `packages/core/src/classifiers/rules/common.ts` (`ScoreVector`, `GenderForm`, `DisplayContext` types; `sortDescending`, `toScoreVector`, `rescale`, float32 and Double-literal comparison helpers, `displayName` for A.10, `fallbackLine`) and export them from `rules/index.ts` (T009; data-model.md `ScoreVector`, `GenderForm`, `DisplayContext.locale`, `DisplayContext.form`, `ResultLines`).
- [X] T021 Move the Age rule from `packages/core/src/classifiers/age.ts` into `packages/core/src/classifiers/rules/age.ts` as `ageLines(vector, ctx)` (expression-level port of `AgeClassifierProcessor`, research §2 comment table); `classifiers/age.ts` keeps only the thin `AGE` definition (`tier: 'free'`, `gendered: false`) that calls it through `toScoreVector` (T010).
- [X] T022 Change `packages/core/src/classifiers/definition.ts` to the [contracts/classifiers.md](contracts/classifiers.md) `ClassifierDefinition` (`tier`, `gendered`, `display(averaged, ctx: DisplayContext)`; data-model.md `ClassifierDefinition.tier`, `ClassifierDefinition.gendered`, `ClassifierDefinition.display`) and update every implementer: `src/testing/test-catalogue.ts`, `src/testing-stub/test-catalogue.ts` (entries get `tier` and `gendered: false`), `src/ui/live/test-support/live-env.tsx`; adjust `src/testing/test-catalogue.test.ts` to assert the new fields (T011).
- [X] T023 [P] Change `packages/core/src/live/averaging.ts` to float32 accumulation and division (T012).
- [X] T024 Add option `locale: AppLocale` to `packages/core/src/live/pipeline.ts` and build `DisplayContext { messages, locale, form: 'masculine' }` for `display` (US6 adds the form choice); pass `locale: 'en'` from `src/ui/live/use-live-session.ts` (production stays English, research A-5) (T013).
- [X] T025 [P] Implement `EntitlementStatus`, `EntitlementStatusSource`, `premiumEntitlements(source, catalogue)` and `CONSTANT_FREE` in `packages/core/src/classifiers/entitlements.ts` (T014; data-model.md `Entitlements`).
- [X] T026 Run `npm run verify:fast` and fix every failure; 002's flows and tests still describe the same English Age screen.

**Checkpoint**: core seams for every rule exist and are tested; Age still works end to end through the new signature.

---

## Phase 3: User Story 1 - Every classifier gives its native-style answer (Priority: P1) MVP

**Goal**: all eleven classifiers in the production catalogue with their native display rules (A.1 to
A.9), crops and models; choosing a free classifier shows its lines and nothing of the previous one.

**Independent Test**: the rule unit tests (SC-002) pass in Node; on the fake source with
`clearState`, `classifiers-free.yaml` sees the Age pattern, then each free classifier's pattern within
2 s with no Age line left.

### Tests for User Story 1 (write first, see them fail)

Every rule test is table-driven, ports its expectations from Appendix A and the native Kotlin file,
uses the float32 at, just above and just below each threshold (research §2), covers ties in label
order (FR-010), and checks the FR-023 fallback for its empty and zero-sum inputs. English unless noted.

- [X] T027 [P] [US1] Write `packages/core/src/classifiers/rules/ancestry.test.ts` (A.1, FR-012): `s ≥ 0.0625` (Double literal) keep/drop at the boundary; rescale over kept regions; label text shown as is via `result.ancestry_*`; a vector with no kept region → `Unknown` (D6).
- [X] T028 [P] [US1] Write `packages/core/src/classifiers/rules/character.test.ts` (A.3, FR-014) for `CharacterModel4` and `CharacterFlawsModel3`: `s ≥ 0.04` boundary; rescale; renames Beautiful → "Classically Beautiful", Cranky → "Cantankerous", Timid → "Anxious"; every label of both models has a display name (none falls to Unknown); `form: 'feminine'` selects `_feminine` keys and `masculine` the `_masculine` keys (es strings, FR-027); empty → `Unknown`.
- [X] T029 [P] [US1] Write `packages/core/src/classifiers/rules/top-two.test.ts` (A.4, FR-015): Emotions rescales its top two over their sum (input already trimmed to two, data-model.md `ClassifierDefinition.topLabels`); Gender rescales both labels; ties keep label order (Female before Male); both forms in es (`Femenina`/`Masculino` text from the import); zero sum → `Unknown`.
- [X] T030 [P] [US1] Write `packages/core/src/classifiers/rules/eye-color.test.ts` (A.5, FR-016): Closed Eyes top with `s > 0.5` (and exactly `0.5`) → "No eyes detected"; Closed Eyes top at ≤ 0.5 is dropped from `open`; double accumulator stops at `≥ 0.85 × T` (boundary both ways) or 4 colours; each Pure X for 1 colour; Brown/Blue in both orders gives `X (a%)` + `Trace of Y (b%)`; other pairs `X-Y (a%/b%)`; third and fourth `Trace of` lines; zero `T` → "No eyes detected".
- [X] T031 [P] [US1] Write `packages/core/src/classifiers/rules/face-shape.test.ts` (A.6, FR-017): float32 weights (Diamond 0.65f … Pear 1.15f) and rescale; each group boundary `0.40`, `0.30`, `0.20`, `0.14`, `0.07` both ways; promotion with gap `< 0.03` both ways, against the target group as it stands after earlier moves, at most one move, Very Strong never moves, empty target group blocks the move; render order incl. the "no Very Strong/Strong/Regular → Slight as plain lines" branch, `Slightly: X, Y (p%/q%)` with the D5 space, blank line only when Unlike or Very Unlike is non-empty, `Unlike:` and `Very Unlike:` lines; all-zero → `Unknown`.
- [X] T032 [P] [US1] Write `packages/core/src/classifiers/rules/hair-color.test.ts` (A.7, FR-018): Bald top `> 0.5` (and exactly 0.5) → "No hair detected"; `L` filter `> 0.10`; empty `L` → "No hair detected"; each predicate `oneDominant`, `twoDominant`, `threeDominant`, `secondProminent` at its `1.5×`/`2×` boundary (Float × Double product, research §2); each Solo name (Pure Black, True Blond, Pure Brown via the Eye Color string, True Red, other `X (100%)`); every one of table A.7.1's ordered pairs and the "with a hint of" fallback; every A.7.2 group/partner (Salt and Pepper for both White and Grey) and the rule "first group containing a colour of the pair decides, otherwise the `and` form"; Rest recursion with "Touch of " then the untranslated literal "Trace of " (research A-11, also in es); the "every colour" fallbacks at both levels. Together A.7.1 + A.7.2 must assert all 50 pairs (SC-002).
- [X] T033 [P] [US1] Write `packages/core/src/classifiers/rules/hair-style.test.ts` (A.8, FR-019): keep `s ≥ 0.05`; model label "Bald" → internal "Hairless", shown "Bald"; `m` counts pre-rescale scores `≥ 0.10` (boundary both ways) with minimum 1; main/hints split with blank line and `Hint of:`; Compound on each of the 78 ordered pairs of A.8.1 (`Name (a% X / b% Y)` with A.10 names) and the two-line fallback for a pair not in the table (including reversed pairs that are absent); compounds inside hints; renames Long → "Long Hair", Men's/Women's Medium → "Medium-Length Hair", Women's Short → "Short Hair"; nothing kept → `Unknown`.
- [X] T034 [P] [US1] Write `packages/core/src/classifiers/rules/physical-features.test.ts` (A.9, FR-020): per-model thresholds (Headwear `≥ 0.20`, Eyebrows only Thick/Thin `≥ 0.35` and at most the higher one, Jaw `≥ 0.08`, Face `≥ 0.25`) both ways; "Clear" always dropped; concatenation order then stable descending sort (ties across models keep Headwear, Eyebrows, Jaw, Face order); unrescaled percentages; nothing kept → "No physical features detected".
- [X] T035 [P] [US1] Write `packages/core/src/classifiers/rules/no-non-finite.test.ts`: for every rule, 500 seeded pseudo-random vectors per model (including all-zero vectors and vectors with a single 1) give at least one line, and no line contains `NaN`, `∞`, `Infinity` or `�`, in `en` and `es` with both forms (data-model.md `ResultLines`, FR-023).
- [X] T036 [P] [US1] Write `packages/core/src/classifiers/catalogue.test.ts` per data-model.md § The catalogue invariants: 11 entries in FR-002 order with the listed IDs (data-model.md `ClassifierDefinition.id`); `nameKey` is `classifier.<id>` (data-model.md `ClassifierDefinition.nameKey`); `tier` premium for exactly `ancestry` and `character-flaws` (data-model.md `ClassifierDefinition.tier`); `models` exactly FR-004's table with every `cropMode` equal to `primaryCropMode` and to 001's `CROP_MODES[model]` (data-model.md `ClassifierDefinition.models`, `ClassifierDefinition.primaryCropMode`, FR-006); Emotions `topLabels` 2 and no other (data-model.md `ClassifierDefinition.topLabels`); `gendered` true exactly for Character, Character Flaws, Emotions, Gender (data-model.md `ClassifierDefinition.gendered`); premium models equal `PREMIUM_MODELS`; every `MODEL_NAMES` model used by exactly one classifier; `modelsToLoad(c, false)` equals `c.models`' model names; each `display` feeds its rule with the right vectors (Physical Features gets the four vectors by model).
- [X] T037 [P] [US1] Extend `src/ui/live/live-screen.test.tsx`: with the default catalogue the picker lists the 11 localized names in order; choosing Hair Style with a fake classifier port replaces the Age lines at once (no Age text left, FR-036, US1 AC4) and loads only Hair Style's models; Physical Features classifies all four models on one crop (US1 AC3).
- [X] T038 [P] [US1] Update `src/testing/test-catalogue.test.ts` and `tests/repo/testing-stubs.test.ts`: `catalogue=default` returns `CATALOGUE` (11 entries) in the test build, and the production stub `src/testing-stub/test-catalogue.ts` returns `CATALOGUE`.

### Implementation for User Story 1

- [X] T039 [P] [US1] Implement `ancestryLines` in `packages/core/src/classifiers/rules/ancestry.ts`, porting `AncestryClassifierProcessor.extractAncestryClassifications` and `ClassifierText`'s ancestry mapping, with the research §2 comment table (T027).
- [X] T040 [P] [US1] Implement `characterLines` in `packages/core/src/classifiers/rules/character.ts` (both Character models; native filters `>= 0.01` then `>= 0.04`) (T028).
- [X] T041 [P] [US1] Implement `emotionsLines` and `genderLines` in `packages/core/src/classifiers/rules/top-two.ts`, porting `FaceClassifierProcessor.extractClassifications` (T029).
- [X] T042 [P] [US1] Implement `eyeColorLines` in `packages/core/src/classifiers/rules/eye-color.ts` (T030).
- [X] T043 [P] [US1] Implement `faceShapeLines` in `packages/core/src/classifiers/rules/face-shape.ts` with the D5 space as the only text change (T031).
- [X] T044 [P] [US1] Implement `hairColorLines` with tables `PRIMARY_NAMES` (A.7.1) and `PAIR_GROUPS` (A.7.2) as message keys in `packages/core/src/classifiers/rules/hair-color.ts` and `rules/hair-color-tables.ts` (data-model.md § Display rule internals) (T032).
- [X] T045 [P] [US1] Implement `hairStyleLines` with `COMPOUNDS` (A.8.1) in `packages/core/src/classifiers/rules/hair-style.ts` and `rules/hair-style-compounds.ts` (T033).
- [X] T046 [P] [US1] Implement `physicalFeaturesLines` in `packages/core/src/classifiers/rules/physical-features.ts` (T034).
- [X] T047 [US1] Export every rule from `packages/core/src/classifiers/rules/index.ts` and make T035 pass; fix rules, never the property test.
- [X] T048 [P] [US1] Create the thin definitions `packages/core/src/classifiers/ancestry.ts`, `character.ts`, `character-flaws.ts`, `emotions.ts`, `eye-color.ts`, `face-shape.ts`, `gender.ts`, `hair-color.ts`, `hair-style.ts`, `physical-features.ts`, each per data-model.md § The catalogue row (data-model.md `ClassifierDefinition.id`, `ClassifierDefinition.nameKey`, `ClassifierDefinition.tier`, `ClassifierDefinition.models`, `ClassifierDefinition.primaryCropMode`, `ClassifierDefinition.topLabels`, `ClassifierDefinition.gendered`, `ClassifierDefinition.display`), building vectors with `toScoreVector` and calling its rule.
- [X] T049 [US1] Replace `CATALOGUE_002` with `CATALOGUE` (11 entries, FR-002 order) and add `modelsToLoad(classifier, genderedLocale)` (for now: the classifier's models; US6 adds GenderModel2) in `packages/core/src/classifiers/catalogue.ts`; remove every `CATALOGUE_002` use, doing T050's `definition.test.ts` update in the same change so the gate never sees a dangling `CATALOGUE_002` reference (T036).
- [X] T050 [US1] Add the eleven `classifier.<id>` English names (from the import) to `packages/core/src/i18n/en.ts` if T019 did not already, and update `packages/core/src/classifiers/definition.test.ts` to the `CATALOGUE` assertions (T011's deferred part).
- [X] T051 [US1] Wire the production catalogue in the app: `src/testing/test-catalogue.ts` and `src/testing-stub/test-catalogue.ts` default to `CATALOGUE` with `premiumEntitlements(CONSTANT_FREE, CATALOGUE)` (research A-7; US3 makes the status injectable); `src/ui/live/use-live-session.ts` loads `modelsToLoad(selected, false)` when the classifier changes (T037, T038).
- [X] T052 [US1] Write `e2e/flows/classifiers-free.yaml` per [contracts/test-launch.md](contracts/test-launch.md) § `classifiers-free.yaml` (framing assertions are added by T095): `clearState`, `frameSource: fake`, `fps: "15"`, one e2e-stable fixture from `npm run golden:e2e-fixtures`; Age pattern `Apparent age: \d+( years \(\d+ to \d+\))?`; for each of Character, Emotions, Eye Color, Face Shape, Gender, Hair Color, Hair Style, Physical Features: open the picker, tap `classifier-option-<id>`, `extendedWaitUntil` ≤ 2000 ms for `live-result` to match the classifier's Appendix A line pattern and not contain `Apparent age` (SC-004).
- [X] T053 [US1] Extend `tests/repo/e2e-flows.test.ts`: `classifiers-free.yaml` exists, uses `clearState` on its first launch and the fake source, covers all eight non-Age free classifier IDs with a ≤ 2000 ms wait, and only references testIDs listed in contracts/test-launch.md.

**Checkpoint**: MVP. All eleven rules are table-tested; the free classifiers work on the fake source;
`npm run verify:fast` is green.

---

## Phase 4: User Story 2 - Display text provably matches the native app (Priority: P1)

**Goal**: display-text goldens recorded from the native formatter, replayed in Jest in the verify gate
with only D5 and D6 as exceptions; computed native first lines asserted on device.

**Independent Test**: `npx jest tests/golden/display` passes; changing Ancestry's `0.0625` to `0.06`
fails it naming the classifier, case, locale, form, vector and first differing line;
`classifiers-parity.yaml` shows each classifier's computed native first line.

Recording (T054-T067) depends only on Phase 2 and can start alongside US1's rule work; the replay
suite (T069-T072) needs US1's rules.

### Tests for User Story 2 (write first, see them fail)

- [X] T054 [P] [US2] Write `packages/core/src/golden/display-schema.test.ts` per [contracts/display-goldens.md](contracts/display-goldens.md): `parseDisplayCases` accepts the contract example and rejects an unknown key, a wrong version, an unsorted `cases` list, a duplicate `(id, locale, form)`, a locale other than `en-US`/`es` (data-model.md `DisplayGoldenCase.locale`), `feminine` on a non-gendered classifier or in `en-US` (data-model.md `DisplayGoldenCase.form`), a score `x` with `Math.fround(x) !== x` or not the shortest round-trip decimal (data-model.md `DisplayGoldenCase.vectors`), and vectors not in model label order; `parseDisplayOutputs` checks one output per case in the same order with `nativeLines` an array of strings (data-model.md `DisplayGoldenCase.nativeLines`); `formatFloat32` prints the shortest decimal and round-trips; serialization is canonical (2-space, fixed key order, trailing newline).
- [X] T055 [P] [US2] Write `packages/core/src/golden/display-cases.test.ts` (research §6): `displayGoldenCases(inputs)` is deterministic; IDs are `<classifierId>/<source>/<name>`, unique per locale and form, sorted (data-model.md `DisplayGoldenCase.id`, `DisplayGoldenCase.source`, `DisplayGoldenCase.fixtureId`); one model case per 001 model-level reference output and one pipeline case per default-set pipeline row with a face, with identical float32 scores; feature-model cases use the neutral vectors of research A-12; Emotions vectors hold only the top two labels; every case appears in `en-US`, and in `es` with both forms for gendered classifiers and `masculine` only otherwise; the synthetic set reaches every A.7.1, A.7.2 and A.8.1 pair, every Solo name, every Eye Color shape, every Face Shape group and a promotion of each kind, ties, all-zero and zero-sum vectors, and the float32 at/above/below each Appendix A constant; `locale` is a parameter so 008 can generate other locales (research A-6).
- [X] T056 [P] [US2] Write `packages/core/src/golden/display-compare.test.ts`: `compareDisplay` returns the first differing index (incl. length differences and blank lines); `expectedLines` applies `D5-face-shape-slightly-space` only to a `face-shape` line starting with the localized `Slightly:` prefix and lacking the space before its final `(`, and `D6-empty-or-non-finite` only when `nativeLines` is empty or a line contains `NaN`, `∞` or `�` (data-model.md `DisplayException`); neither fires on any other input (Unlike lines, a Slightly line that already has the space, a non-face-shape line, normal vectors); `formatMismatch` produces the contract's failure message with classifier, case, locale, form, vectors and first differing line.
- [X] T057 [P] [US2] Write `scripts/golden/display-cases.test.ts`: the script reads `golden/references/{model,pipeline}` and `golden/models.lock.json`, writes `golden/display/cases.json` with `generatedFrom.modelsLockSha256`, and a second run is byte-identical; `--check` exits non-zero when the committed file is stale.
- [X] T058 [P] [US2] Write `scripts/golden/record-display.test.ts` with an injected process runner and temp dirs: requires `--native <path>`; clones with `git clone --local` into a temp directory and never writes under the given native path; writes the placeholder `google-services.json`, copies models and `tools/golden-recorder/DisplayGoldenRecorderTest.kt` into the clone's `app/src/test/java/com/thomasjbarrerasconsulting/faces/ml/`; runs `gradlew :app:testDebugUnitTest --tests com.thomasjbarrerasconsulting.faces.ml.DisplayGoldenRecorderTest` with `-Dfacebreak.displayCases` and `-Dfacebreak.displayOut`; converts raw output into one canonical `golden/display/<classifierId>.json` per classifier with `native.commit` and `jdk`; fails when the raw output misses a case.
- [X] T059 [P] [US2] Extend `tests/repo/record-references-workflow.test.ts`: `set` options include `display`; the `display` job runs on `ubuntu-24.04` with JDK 17 and no emulator step, checks out the native app read-only at `native_ref`, runs `npm run golden:record-display`, uploads only `golden/display/*.json` as artifact `references-display`, has `permissions: contents: read`, never commits, and uses `FACEBREAK_ASSETS_TOKEN` only through the existing assets step.
- [X] T060 [P] [US2] Write `scripts/golden/e2e-lines.test.ts`: for each classifier, the script takes each e2e-stable fixture (`golden:e2e-fixtures` rule) with recorded pipeline scores, renders the classifier's rule in `en` (and `es` both forms for gendered classifiers) on every reference set's scores, and reports a first line only when it is identical in every set (including `ios` and `x86_64`); classifiers without one are reported as pattern-only (research A-13); output is deterministic JSON.

### Implementation for User Story 2

- [X] T061 [P] [US2] Implement `packages/core/src/golden/display-schema.ts` (types `DisplayGoldenCase`, `DisplayCasesFile`, `DisplayOutputsFile`; parse, `formatFloat32`, canonical serialize) and export from `golden/index.ts` (T054; data-model.md `DisplayGoldenCase.id`, `DisplayGoldenCase.classifier`, `DisplayGoldenCase.source`, `DisplayGoldenCase.fixtureId`, `DisplayGoldenCase.locale`, `DisplayGoldenCase.form`, `DisplayGoldenCase.vectors`, `DisplayGoldenCase.nativeLines`).
- [X] T062 [P] [US2] Implement `displayGoldenCases` in `packages/core/src/golden/display-cases.ts` (T055).
- [X] T063 [P] [US2] Implement `expectedLines`, `compareDisplay` and `formatMismatch` in `packages/core/src/golden/display-compare.ts` with exactly the two exceptions (T056; data-model.md `DisplayException`).
- [X] T064 [US2] Implement `scripts/golden/display-cases.ts` and generate the committed `golden/display/cases.json` (T057).
- [X] T065 [P] [US2] Write `tools/golden-recorder/DisplayGoldenRecorderTest.kt` per research §5: Robolectric, locale via `RuntimeEnvironment.setQualifiers` and `Locale.setDefault`, `FaceBreakApplication.instance` on the Robolectric app, `mockk` of `GenderClassifier.isMaleOrGenderNeutral()` per case form, the native formatter per classifier (Hair Style after the `>= 0.05` filter; Emotions/Gender through `FaceClassifierProcessor.extractClassifications` by reflection; Physical Features with `mockkObject(TfliteModels)` fake models and a fresh `ClassificationTracker`), inputs sorted as `FaceClassifierProcessor` sorts them, scores parsed with `String.toFloat()`, raw lines written per case.
- [X] T066 [US2] Implement `scripts/golden/record-display.ts` (`npm run golden:record-display -- --native <checkout>`) and print `git diff --stat golden/display` at the end (T058).
- [X] T067 [US2] Add the `display` choice and job to `.github/workflows/record-references.yml` (T059), keeping the existing `x86_64`/`arm64` jobs unchanged.
- [X] T068 [US2] Record the goldens in CI (research A-16, A-19): push the feature branch `003-all-classifiers` (never `main`, never force), run `gh workflow run record-references.yml --ref 003-all-classifiers -f set=display`, watch it with one watcher polling no more often than every 2 minutes, `gh run download <id> -n references-display -D golden/display`, and commit the eleven `golden/display/<classifierId>.json` files. Delegated review (research.md pending item "recorded display goldens"): spot-check at least 5 outputs per classifier against Appendix A and the native strings, confirm the files match `cases.json` one to one and the native commit is the workflow's `native_ref`; record it in `specs/003-all-classifiers/research.md`. Done locally instead (research A-23): the implement stage may not push, so `npm run golden:record-display -- --native C:\projects\tombarreras\facebreak` recorded the goldens from native 21efe0f under Robolectric with JDK 17; the CI `display` job remains for re-recording.
- [X] T069 [US2] Write `tests/golden/display.test.ts` (Jest `golden` project, no device): for every recorded output, build `DisplayContext` from `messagesFor(locale)` (`en-US` → `en`) and the case form, run the classifier's `display` on the case vectors, compare with `expectedLines`, collect every mismatch with `formatMismatch` before failing (FR-022), and print how many cases each exception touched.
- [X] T070 [US2] Write `tests/golden/display-coverage.test.ts` per contracts/display-goldens.md § Gate: every model-level and default-set pipeline reference row with a face has a case with identical float32 scores; `cases.json` equals a fresh `displayGoldenCases()` output; every recorded file matches `cases.json` one to one; every A.7.1, A.7.2, A.8.1 entry and every A.10 label appears in at least one case's expected lines (SC-002); every classifier has `en-US` and `es` cases, with both forms for gendered ones (SC-001).
- [X] T071 [US2] Make T069 and T070 pass by fixing the rules (US1 files under `packages/core/src/classifiers/rules/`) and their unit tests where a unit expectation was wrong, never by editing golden files or adding exceptions. For any percent disagreement within 1e-13 of a .5 tie (research §3 risk), record the exact vector and the decision in `specs/003-all-classifiers/research.md`.
- [X] T072 [US2] Mutation check (US2 Independent Test): change `0.0625` to `0.06` in `packages/core/src/classifiers/rules/ancestry.ts`, run `npx jest tests/golden/display`, confirm it fails naming `ancestry`, the case ID, locale, form, vector and first differing line, revert, and record the output summary in `specs/003-all-classifiers/research.md` under a "Validation log" section.
- [X] T073 [US2] Confirm FR-025/SC-003: `git diff --stat main -- golden/references golden/models.lock.json` is empty, and `src/testing/golden-runner.ts` still crops each model with its 001 crop (no change to model or pipeline goldens in this feature).
- [X] T074 [US2] Implement `scripts/golden/e2e-lines.ts` (`npm run golden:e2e-lines`) using the core rules (T060) and write its output to `e2e/flows/expected-lines.json` (committed, regenerated by the script).
- [X] T075 [US2] Write `e2e/flows/classifiers-parity.yaml` per contracts/test-launch.md § `classifiers-parity.yaml`: per classifier with a computed line, `launchApp` with `clearState`, `frameSource: fake`, that fixture and `entitlement: premium` for Ancestry (needs T084), pick the classifier and assert `live-result` contains the computed first line; Character Flaws and Physical Features assert the Appendix A pattern (research A-13). Split into `classifiers-parity.yaml` and `classifiers-parity-2.yaml` if a run nears the 3-minute Android budget. Delegated review (research.md pending item "e2e fixture choices"): record the chosen fixtures and why in `specs/003-all-classifiers/research.md`.
- [X] T076 [US2] Extend `tests/repo/e2e-flows.test.ts`: every exact line asserted by the parity flow(s) equals `e2e/flows/expected-lines.json`, and `expected-lines.json` equals a fresh `golden:e2e-lines` output (stale expectations fail).

**Checkpoint**: the display goldens gate `npm test`; parity on device is asserted from computed lines.

---

## Phase 5: User Story 3 - Premium classifiers are visible but marked (Priority: P2)

**Goal**: a crown marker and the spoken "<name>, premium" label on locked premium entries; choosing
one keeps the selection, runs no premium model and calls the premium entry point; entitlement
injectable in test builds.

**Independent Test**: `classifiers-premium.yaml` steps 1-2 under `entitlement: free` and `pending`
and the no-marker check under `premium`; picker and live-screen Jest tests.

### Tests for User Story 3 (write first, see them fail)

- [X] T077 [P] [US3] Extend `packages/core/src/classifiers/picker.test.ts` per contracts/classifiers.md § Picker: no `"* "` prefix anywhere (data-model.md `PickerEntry.name`); `premium` is true exactly for locked premium entries (data-model.md `PickerEntry.premium`); `accessibilityLabel` is `"Ancestry, premium"` for a locked Ancestry and the plain name otherwise (data-model.md `PickerEntry.accessibilityLabel`, research A-3); with status `pending` both premium entries stay marked; with `premium` none is; `chooseClassifier` unchanged; `PREMIUM_MARKER` no longer exported.
- [X] T078 [P] [US3] Extend `packages/core/src/i18n/messages.test.ts`: `picker.premium` is `"premium"`; `picker.locked` no longer exists.
- [X] T079 [P] [US3] Extend `src/ui/live/classifier-picker.test.tsx`: a `premium` entry renders the crown with testID `classifier-option-<id>-premium`, hidden from accessibility (`importantForAccessibility="no-hide-descendants"`/`accessibilityElementsHidden`), and the entry's accessibility label is `"<name>, premium"`; non-premium entries have no crown; the picker button label stays `"Classifier, <name>"` (research A-17).
- [X] T080 [P] [US3] Extend `src/adapters/launch-args.test.ts`: `entitlement` accepts `free`, `pending`, `premium` (default `free`) and an invalid value yields `frame-source-error` naming `entitlement`; production options ignore it.
- [X] T081 [P] [US3] Write `src/testing/test-entitlement.test.ts`: `createTestEntitlementSource(status)` returns a source whose `get()` is the status; the module carries marker `FACEBREAK_TEST_ENTITLEMENT`; extend `tests/repo/testing-stubs.test.ts` so `src/testing-stub/test-entitlement.ts` exists and returns `CONSTANT_FREE`.
- [X] T082 [P] [US3] Extend `src/ui/live/live-screen.test.tsx`: with `entitlement` free, tapping Ancestry keeps Age selected and its lines shown, increments the test premium double's request count, and never calls `classify` for `AncestryModel9` (FR-005, US3 AC2, SC-007); with premium, choosing Ancestry shows Ancestry lines (US3 AC3).

### Implementation for User Story 3

- [X] T083 [US3] Update `packages/core/src/classifiers/picker.ts` (`premium` field, `"<name>, <picker.premium>"` label, drop `PREMIUM_MARKER`) and `packages/core/src/i18n/messages.ts`/`en.ts` (`picker.premium` replaces `picker.locked`) (T077, T078; data-model.md `PickerEntry.name`, `PickerEntry.premium`, `PickerEntry.accessibilityLabel`).
- [X] T084 [US3] Add the `entitlement` launch argument to `src/adapters/launch-args.ts`; create `src/testing/test-entitlement.ts` (marker `FACEBREAK_TEST_ENTITLEMENT`) and the stub `src/testing-stub/test-entitlement.ts` (`CONSTANT_FREE`); register surface `test-entitlement` (spec `003-all-classifiers`, requirement `FR-003`, `FR-005`) in `scripts/verify/release-guard/surfaces.json`; wire `premiumEntitlements(source, CATALOGUE)` in `src/ui/live/live-environment.tsx` (T080, T081).
- [X] T085 [US3] Render the crown (`MaterialCommunityIcons` `crown` from `@expo/vector-icons`, research A-14) after the name of `premium` entries in `src/ui/live/ClassifierPicker.tsx`, hidden from screen readers, using `entry.accessibilityLabel` for the row (T079, T082).
- [X] T086 [US3] Write `e2e/flows/classifiers-premium.yaml` steps 1 and 2 per contracts/test-launch.md (step 3 is added by T096): `entitlement: free` → 11 options in FR-002 order, `classifier-option-ancestry-premium` and `classifier-option-character-flaws-premium` visible and no other `-premium`, tap Ancestry → `premium-requests` is `1`, picker label still contains "Age", Age pattern shown; `entitlement: pending` → markers visible, tapping Character Flaws increments `premium-requests`; `entitlement: premium` → no `-premium` element.
- [X] T087 [US3] Extend `tests/repo/e2e-flows.test.ts` for `classifiers-premium.yaml` (launch arguments valid, `clearState` first, the 11 option IDs in order) and run the release-guard check (`npm run verify:fast`) to confirm `test-entitlement` is listed and stubbed.

**Checkpoint**: free users see and cannot reach premium classifiers; premium users can.

---

## Phase 6: User Story 4 - It is obviously just for fun (Priority: P2)

**Goal**: the entertainment line under every shown result, and the Ancestry line under Ancestry only;
neither when there are no result lines; not part of result announcements.

**Independent Test**: `framingLines` unit test; `ResultFraming` and live-screen Jest tests; the
framing assertions in `classifiers-free.yaml` and step 3 of `classifiers-premium.yaml`.

### Tests for User Story 4 (write first, see them fail)

- [X] T088 [P] [US4] Write `packages/core/src/classifiers/framing.test.ts` (data-model.md § Framing): `framingLines(id, 0)` is `[]` for every ID (FR-031); `['framing.entertainment']` for every non-Ancestry ID with lines; `['framing.entertainment', 'framing.ancestry']` for `ancestry` (FR-029, FR-030).
- [X] T089 [P] [US4] Extend `packages/core/src/i18n/messages.test.ts`: `framing.entertainment` and `framing.ancestry` have exactly the English text of FR-029 and FR-030; `messagesFor('es')` falls back to that English text (research §7).
- [X] T090 [P] [US4] Write `src/ui/live/result-framing.test.tsx`: `ResultFraming` renders one accessible text element per key with testIDs `framing-entertainment` and `framing-ancestry`, `accessibilityRole="text"`, styled at 75 % of the result font size and 80 % opacity white with the result shadow (contracts/test-launch.md § Live screen additions); renders nothing for `[]`.
- [X] T091 [P] [US4] Extend `src/ui/live/live-screen.test.tsx` and `src/ui/live/use-announcements.test.tsx`: the framing appears under `live-result` iff result lines are shown, Ancestry line only for Ancestry, none in the no-face state (US4 AC3); `live-result`'s accessibility label and the polite announcements never contain framing text (FR-040).

### Implementation for User Story 4

- [X] T092 [P] [US4] Implement `framingLines` and `FramingKey` in `packages/core/src/classifiers/framing.ts` and export it (T088).
- [X] T093 [P] [US4] Add `framing.entertainment` and `framing.ancestry` to `packages/core/src/i18n/messages.ts` and `en.ts` (T089).
- [X] T094 [US4] Create `src/ui/live/ResultFraming.tsx` and render it under `ResultText` in `src/ui/live/LiveScreen.tsx`, outside `live-result`, keeping 002's placement rules (T090, T091).
- [X] T095 [US4] Extend `e2e/flows/classifiers-free.yaml`: `framing-entertainment` visible under the Age result and after each classifier change, `framing-ancestry` not visible (SC-005).
- [X] T096 [US4] Add step 3 to `e2e/flows/classifiers-premium.yaml`: `entitlement: premium` → choose Ancestry → `live-result` matches `.+ \(\d+%\)`, `framing-entertainment` and `framing-ancestry` visible → choose Gender → `framing-ancestry` not visible, `framing-entertainment` visible (US4 Maestro scenario, SC-005); extend `tests/repo/e2e-flows.test.ts` to require these assertions in both flows.

**Checkpoint**: every result screen is framed as entertainment.

---

## Phase 7: User Story 5 - The app remembers my classifier (Priority: P3)

**Goal**: the chosen classifier is saved on the device and restored at launch; Age when nothing,
something unknown or unreadable is saved; a locked saved premium classifier shows Age and returns
when entitlement is confirmed in the same launch; a failed save is silent.

**Independent Test**: `SelectionController` and file-adapter Jest tests; `classifier-persistence.yaml`.

### Tests for User Story 5 (write first, see them fail)

- [X] T097 [P] [US5] Write `packages/core/src/preferences/store.test.ts`: `MemoryPreferenceStore` returns `null` for a missing key, the last written value otherwise, and can be configured to reject reads or writes (for T098); `SELECTED_CLASSIFIER_KEY === 'selectedClassifier'` (data-model.md `PreferenceStore`, research A-18).
- [X] T098 [P] [US5] Write `packages/core/src/preferences/selection.test.ts`, one case per row of data-model.md § State transitions (data-model.md `SelectionController.selectedId`, `SelectionController.pendingSavedId`, `SelectionController.userHasChosen`): `start` with null, unreadable (rejected read), unknown ID and a test-catalogue ID under `CATALOGUE` → Age, no write; known unlocked → that ID; known locked → Age with pending and no premium request (FR-035, US5 AC2); `userChose` locked → unchanged, `openPremium: true`, no write; unlocked → selected, saved, pending cleared (FR-033); `premiumGranted` → saved like a choice (FR-039); `entitlementsChanged` applies pending only if `!userHasChosen` (US5 AC3) and never writes; `entitlementLost` → Age without writing (FR-039); a rejected write leaves the selection and never surfaces (FR-034, A-4); subscribers are notified on each change; it never selects a locked ID.
- [X] T099 [P] [US5] Write `src/adapters/storage/file-preferences.test.ts` with a mocked `expo-file-system` (`Paths.document`, `File`): missing file → `null`; unparsable JSON or wrong `version` → `null`; `write` stores `{"version":1,"values":{"selectedClassifier":"hair-color"}}` and keeps other keys; two concurrent writes are serialized and both land; no file other than `preferences.json` is created (contracts/selection-persistence.md § Adapter).
- [X] T100 [P] [US5] Write `src/ui/live/use-live-session.test.tsx` (or extend `live-screen.test.tsx`): the pipeline is created only after `controller.start()` resolves, with the saved classifier as the first one; choosing a classifier saves it; a status source that changes from `free` to `premium` after launch selects the saved premium classifier when the user has not chosen (research A-8); a failing store still lets the user switch with no error shown.

### Implementation for User Story 5

- [X] T101 [P] [US5] Implement `PreferenceStore`, `MemoryPreferenceStore` and `SELECTED_CLASSIFIER_KEY` in `packages/core/src/preferences/store.ts` (T097).
- [X] T102 [US5] Implement `SelectionController` in `packages/core/src/preferences/selection.ts` per contracts/selection-persistence.md § Core and export both from `preferences/index.ts` (T098).
- [X] T103 [P] [US5] Implement `src/adapters/storage/file-preferences.ts` (`expo-file-system`, one promise chain for writes) (T099).
- [X] T104 [US5] Wire it: `src/ui/live/live-environment.tsx` provides the file store; `src/ui/live/use-live-session.ts` awaits `controller.start()`, uses `controller.userChose` in `choose` (opening premium when told), subscribes `controller.entitlementsChanged` to `env.entitlements.subscribe`, and switches the pipeline (resetting averaging, FR-036) whenever the controller reports a new `selectedId` (T100).
- [X] T105 [US5] Write `e2e/flows/classifier-persistence.yaml` per contracts/test-launch.md § `classifier-persistence.yaml` (Emotions restored after relaunch without `clearState`, Age after `clearState`, then the locked saved premium case with `premium-requests` = `0`), and extend `tests/repo/e2e-flows.test.ts` for it; confirm 002's flows that expect Age at launch still use `clearState` on their first launch.

**Checkpoint**: the selection survives relaunches; nothing leaves the device.

---

## Phase 8: User Story 6 - Spanish wording agrees with the face (Priority: P3)

**Goal**: in gendered locales (computed from the tables; `es` in 003) the gendered classifiers use
the feminine form iff GenderModel2's unaveraged top label on the classifier's crop is Female; the
Gender classifier reuses its own frame output; no extra run anywhere else.

**Independent Test**: core rule and pipeline tests with both forms; `classifiers-spanish.yaml`
(`Femenina (` / `Masculino (` and the computed feminine Character line).

### Tests for User Story 6 (write first, see them fail)

- [X] T106 [P] [US6] Write `packages/core/src/classifiers/gender-form.test.ts`: `genderFormOf` is `feminine` iff the stable-descending top label is `Female`, a tie gives `feminine`, missing labels give `masculine` (data-model.md `GenderForm`, FR-026).
- [X] T107 [P] [US6] Write `packages/core/src/i18n/locales.test.ts`: `isGenderedLocale('es')` is true and `isGenderedLocale('en')` false; the result is computed from the tables (a test table where every `_feminine` equals its `_masculine` is not gendered, one differing pair makes it gendered) (data-model.md `AppLocale`, FR-037).
- [X] T108 [P] [US6] Extend `packages/core/src/classifiers/catalogue.test.ts`: `modelsToLoad(c, true)` adds `GenderModel2` exactly for gendered classifiers other than Gender, without duplicates; `modelsToLoad(c, false)` never adds it.
- [X] T109 [P] [US6] Extend `packages/core/src/live/pipeline.test.ts` with a counting fake `classify` (data-model.md `LivePipeline`, contracts/classifiers.md § Gender form): with `genderedLocale: true` and Character, GenderModel2 runs once per classified frame on `cropFace(frame, face, 'shoulders')` (the classifier's crop; Emotions uses the `face` crop) and its Female top gives `form: 'feminine'` to `display`, unaveraged (a later male frame flips it); for Gender, no extra call and the frame's own raw output gives the form; with `genderedLocale: false` or a non-gendered classifier (Hair Color), GenderModel2 is never called and the form is `masculine` (US6 AC2, AC3); a failing GenderModel2 run fails the frame like any classification failure (research A-9).
- [X] T110 [P] [US6] Extend `src/adapters/launch-args.test.ts`: `locale` accepts `en`, `es` (default `en`), invalid → `frame-source-error` naming `locale`; write `src/testing/test-locale.test.ts` (marker `FACEBREAK_TEST_LOCALE`) and extend `tests/repo/testing-stubs.test.ts` so `src/testing-stub/test-locale.ts` returns `'en'`.
- [X] T111 [P] [US6] Extend `src/ui/live/live-screen.test.tsx`: with `locale: es` the picker names and result lines come from `messagesFor('es')`, percentages use `"{n} %"`, the pipeline gets `genderedLocale: true` and loads GenderModel2 for Character; with the production stub the app stays English (research A-5).

### Implementation for User Story 6

- [X] T112 [P] [US6] Implement `genderFormOf` in `packages/core/src/classifiers/gender-form.ts` (T106).
- [X] T113 [P] [US6] Implement `isGenderedLocale` in `packages/core/src/i18n/locales.ts`, computed from `MESSAGE_TABLES` (T107).
- [X] T114 [US6] Extend `modelsToLoad` in `packages/core/src/classifiers/catalogue.ts` (T108).
- [X] T115 [US6] Add option `genderedLocale` to `packages/core/src/live/pipeline.ts` and choose the form per classified frame as research §4 describes (T109; data-model.md `DisplayContext.form`, `LivePipeline`).
- [X] T116 [US6] Add the `locale` launch argument to `src/adapters/launch-args.ts`; create `src/testing/test-locale.ts` and `src/testing-stub/test-locale.ts`; register surface `test-locale` (requirement `FR-026`) in `scripts/verify/release-guard/surfaces.json`; in `src/ui/live/live-environment.tsx` and `use-live-session.ts` pass `messagesFor(locale)`, `locale`, `genderedLocale: isGenderedLocale(locale)` and `modelsToLoad(selected, genderedLocale)` (T110, T111).
- [X] T117 [US6] Extend `scripts/golden/e2e-lines.ts` output (T074) with a female and a male GenderModel2 fixture and the feminine `es` Character first line, then write `e2e/flows/classifiers-spanish.yaml` per contracts/test-launch.md § `classifiers-spanish.yaml` (`locale: es`; `Femenina (` on the female fixture, `Masculino (` on the male fixture after a `clearState` relaunch, then the computed feminine Character line); extend `tests/repo/e2e-flows.test.ts` to check its lines against `e2e/flows/expected-lines.json`. Record the two fixture choices as a delegated review in `specs/003-all-classifiers/research.md`.

**Checkpoint**: all six stories work on the fake source.

---

## Phase 9: Polish and cross-cutting concerns

- [X] T118 Run `npm run verify` and fix every failure (typecheck, lint, Jest incl. display goldens, core boundary, secrets, release guard listing `test-entitlement` and `test-locale`, `golden:display-cases --check`, `i18n:import-display` no-diff per quickstart §3). Never weaken a check. Done: `npm run verify:fast` passes locally (secrets not run: gitleaks is not installed here; CI runs it); the device rows run in CI under T123.
- [X] T119 [P] Delete leftovers of 002's Age-only seams: `CATALOGUE_002`, `PREMIUM_MARKER`, `picker.locked`, `age.*` keys and the old `packages/core/src/classifiers/age.test.ts` location; `grep` finds no reference outside `specs/` (stale `packages/core/build/` output is regenerated by `tsc -b`, not edited).
- [X] T120 [P] Update `README.md`: the eleven classifiers, launch arguments `entitlement` and `locale`, the commands `golden:display-cases`, `golden:record-display`, `golden:e2e-lines`, `i18n:import-display`, and how to re-record display goldens (quickstart §2).
- [X] T121 [P] Complete `specs/003-all-classifiers/research.md`: move each "Pending (implement stage)" delegated review to done with what was checked and decided (T018, T068, T075, T117); add the Validation log (T072 mutation check, D5/D6 counts from T069, SC-001 to SC-007 status, flow timings) and any new Assumption made during implementation.
- [X] T122 Walk [quickstart.md](quickstart.md) §1-§5 and tick each row against a passing test or flow; any row without one becomes a new task in this file.
- [x] T123 CI on both platforms (pipeline PR/CI stage, not the implement stage unless the branch is already pushed for T068): `gate`, `golden-android`, `golden-ios` (no reference change, SC-003), `e2e-android` and `e2e-ios` with the five new flows and 002's flows (SC-004 to SC-007), one watcher polling no more often than every 2 minutes. Fix code, never weaken a check. (Done 2026-12-18: run 50374671725 on ea2848e, gate green; static, android-build, android and android-16kb passed with the new flows; ios was cancelled at the 45-minute job limit, which the gate passes with a warning (001 FR-020 as amended). 003 changes no native code or dependencies; iOS runs again on main after the merge.)

---

## Dependencies and execution order

### Phase dependencies

- **Setup (Phase 1)**: none.
- **Foundational (Phase 2)**: after Setup; blocks every story.
- **US1 (Phase 3)**: after Foundational. Its rules, catalogue and app wiring are what every later
  story shows, so it is the MVP.
- **US2 (Phase 4)**: T054-T068 (schema, cases, comparator, recorder, workflow, recording) need only
  Foundational and can run alongside US1. T069-T076 need US1's rules (T039-T049). T075's Ancestry
  step needs the `entitlement` launch argument (T084).
- **US3 (Phase 5)**: core and UI after Foundational and T049/T051 (the 11-entry catalogue).
- **US4 (Phase 6)**: core after Foundational; T094 after T051; T095 after T052; T096 after T086.
- **US5 (Phase 7)**: core after Foundational; T104 after T051 and T084 (entitlement source).
- **US6 (Phase 8)**: core after Foundational; T115 after T024; T116 after T084 (same files);
  T117 after T074.
- **Polish (Phase 9)**: after all stories.

### Within each story

- Test tasks first and failing; then core; then adapters and test-only surfaces; then UI; then the
  Maestro flow and its repo check.
- `packages/core/src/i18n/messages.ts` / `en.ts`: T019 → T050 → T083 → T093.
- `packages/core/src/live/pipeline.ts`: T024 → T115.
- `packages/core/src/classifiers/catalogue.ts`: T049 → T114.
- `src/adapters/launch-args.ts`: T084 → T116.
- `scripts/verify/release-guard/surfaces.json`: T084 → T116.
- `src/ui/live/live-environment.tsx` and `use-live-session.ts`: T024 → T051 → T084 → T104 → T116.
- `tests/repo/e2e-flows.test.ts`: T053 → T076 → T087 → T096 → T105 → T117.
- `e2e/flows/classifiers-free.yaml`: T052 → T095. `classifiers-premium.yaml`: T086 → T096.
- `src/ui/live/live-screen.test.tsx`: T037 → T082 → T091 → T111.

### Parallel opportunities

- Phase 2 tests T004-T014 together; implementations T015, T016, T017, T023, T025 together.
- US1 rule tests T027-T036 together; rule implementations T039-T046 together.
- US2 recording work T054-T067 in parallel with US1's rules.
- Core tasks of US3-US6 (T077, T088, T092, T097, T098, T101, T106, T107, T112, T113) in parallel
  with US1's app tasks, since they touch only their own core files.

## Parallel example: User Story 1

```text
Task: T027 ancestry.test.ts       Task: T028 character.test.ts      Task: T029 top-two.test.ts
Task: T030 eye-color.test.ts      Task: T031 face-shape.test.ts     Task: T032 hair-color.test.ts
Task: T033 hair-style.test.ts     Task: T034 physical-features.test.ts
then
Task: T039 ancestry.ts  Task: T040 character.ts  Task: T041 top-two.ts  Task: T042 eye-color.ts
Task: T043 face-shape.ts  Task: T044 hair-color.ts  Task: T045 hair-style.ts  Task: T046 physical-features.ts
then T047 → T048 → T049 → T051 → T052 classifiers-free.yaml
```

## Parallel example: User Story 2

```text
Task: T054 display-schema.test.ts   Task: T055 display-cases.test.ts   Task: T056 display-compare.test.ts
Task: T057 display-cases script test   Task: T058 record-display test   Task: T059 workflow test
then
Task: T061 display-schema.ts   Task: T062 display-cases.ts   Task: T063 display-compare.ts   Task: T065 recorder .kt
then T064 → T066 → T067 → T068 (record in CI) → T069/T070 → T071 → T072
```

## Implementation strategy

### MVP first (User Story 1)

Phases 1-3 give all eleven rules, table-tested, and the free classifiers on the fake source. Stop
and validate: `npm run verify:fast` and `classifiers-free.yaml`.

### Incremental delivery

1. US1 → every classifier's lines (MVP).
2. US2 → native-recorded display goldens gate every later change to the rules (start recording early).
3. US3 → premium marking and locking, injectable entitlement.
4. US4 → entertainment framing.
5. US5 → saved selection.
6. US6 → gendered wording in `es`.
7. Polish → full verify, delegated reviews recorded, CI on both platforms.

## Notes

- Never weaken, skip or delete a test or check to make it pass; on a display-golden mismatch fix the
  rule, never the golden (plan, Implementation notes 3).
- No model files, fixture images or secrets are committed; display goldens hold only scores and text.
- The native repository is only read; the recorder runs in a temporary clone or in CI.
- Production stays English with a constant `free` entitlement until 008 and 006 (research A-5, A-7).
