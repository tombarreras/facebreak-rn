# Data Model: All Classifiers, Display Rules & Golden Parity

Entities from the spec's Key Entities, refined for the design in [research.md](research.md). Types
are TypeScript in `packages/core/src/` unless stated. Contracts: [contracts/](contracts/).

## ClassifierDefinition (changed from 002)

| Field | Type | Rule |
|---|---|---|
| `id` | `ClassifierId` | One of the 11 IDs below; stable; what is saved (FR-033) |
| `nameKey` | `MessageKey` | `classifier.<id>`; localized (FR-002) |
| `fixedName?` | `string` | Test catalogues only (002) |
| `tier` | `'free' \| 'premium'` | Premium: `ancestry`, `character-flaws` only (FR-003, constitution) |
| `models` | `readonly { model: ModelName; cropMode: CropMode }[]` | Exactly FR-004's table; every `cropMode` equals `primaryCropMode` (FR-006) |
| `primaryCropMode` | `CropMode` | FR-006; also the drawn box (FR-007, 002 FR-014) |
| `topLabels?` | `number` | Emotions 2 (002 FR-039); others unset |
| `gendered` | `boolean` | True for Character, Character Flaws, Emotions, Gender (FR-026) |
| `display(averaged, ctx)` | `(ReadonlyMap<ModelName, Scores>, DisplayContext) => string[]` | Builds `ScoreVector`s in `MODEL_LABELS` order and calls the rule |

`ClassifierId = 'ancestry' | 'age' | 'character' | 'character-flaws' | 'emotions' | 'eye-color' |
'face-shape' | 'gender' | 'hair-color' | 'hair-style' | 'physical-features'`.

### The catalogue (`CATALOGUE`, picker order FR-002)

| # | id | Models | Crop | Tier | Gendered | Rule |
|---|---|---|---|---|---|---|
| 1 | `ancestry` | AncestryModel9 | face | premium | no | A.1 |
| 2 | `age` | AgeModel5 | shoulders | free | no | A.2 |
| 3 | `character` | CharacterModel4 | shoulders | free | yes | A.3 |
| 4 | `character-flaws` | CharacterFlawsModel3 | shoulders | premium | yes | A.3 |
| 5 | `emotions` | EmotionsModel1600 (`topLabels` 2) | face | free | yes | A.4 |
| 6 | `eye-color` | EyeColorModel3 | eyes | free | no | A.5 |
| 7 | `face-shape` | FaceShapeModel1000d | face | free | no | A.6 |
| 8 | `gender` | GenderModel2 | shoulders | free | yes | A.4 |
| 9 | `hair-color` | HairColorModel8 | shoulders | free | no | A.7 |
| 10 | `hair-style` | HairStyleModel4 | shoulders | free | no | A.8 |
| 11 | `physical-features` | HeadwearModel3, EyebrowsModel, JawModel5, FeaturesFaceModel5 | shoulders | free | no | A.9 |

Invariants (unit-tested): 11 entries, unique IDs, this order; `DEFAULT_CLASSIFIER_ID = 'age'` is
present and free; each model's crop equals `CROP_MODES[model]` (001); the set of premium models equals
`PREMIUM_MODELS`; every model of `MODEL_NAMES` is used by exactly one classifier.

## ScoreVector

`readonly { label: string; score: number }[]` — one entry per label, **model label order**
(`MODEL_LABELS[model]`, equal to `golden/models.lock.json`). Scores are float32 values (`Math.fround`
applied on entry). Labels missing from the averaged map (Emotions keeps two) are omitted. Sorting is
the rule's job: stable descending, ties in label order (FR-010).

## MODEL_LABELS

`Readonly<Record<ModelName, readonly string[]>>` in `packages/core/src/models/labels.ts`, replacing
the Age-only `AGE_MODEL5_LABELS` (kept as an alias). A repo test checks it equals the lock file.

## GenderForm

`'masculine' | 'feminine'`. Input to display rules (FR-027). Chosen per frame by `genderFormOf(
genderScores)`: `feminine` iff the stable-descending top label is `Female`.

## DisplayContext

| Field | Type | Rule |
|---|---|---|
| `messages` | `Messages` | Localized strings incl. `result.*` keys (FR-011, FR-028) |
| `locale` | `AppLocale` | Selects the percent pattern (FR-009) |
| `form` | `GenderForm` | `masculine` unless chosen per FR-026 |

## ResultLines

`string[]`, ordered; a blank line is `''`. Never empty when a face was classified (FR-023): the
classifier's "nothing detected" line or `result.classification_unknown`. No line contains `NaN`, `∞`
or `�` (unit-tested property over random vectors).

## Display rule internals (per Appendix A)

- **Face Shape groups**: `VeryStrong | Strong | Regular | Slight | Unlike | VeryUnlike`; each a list of
  `{label, weightedScore}`; promotion walks Strong → VeryUnlike once (A.6 step 3).
- **Hair Color list `L`**: rescaled entries above 0.10 without Bald; predicates `oneDominant`,
  `twoDominant`, `threeDominant`, `secondProminent`; tables `PRIMARY_NAMES` (A.7.1, ordered pairs →
  message key) and `PAIR_GROUPS` (A.7.2, ordered groups of `{colour, partners[] → key}`); `Rest`
  recursion with prefix `result.haircolor_touch_of` then the literal `"Trace of "` (research A-11).
- **Hair Style**: kept styles (≥ 0.05), `m` from pre-rescale scores ≥ 0.10 (min 1), `main` / `hints`;
  `COMPOUNDS` (A.8.1, ordered pairs → key); model label `Bald` is renamed `Hairless` before lookup.
- **Eye Color**: `open` list without Closed Eyes, double accumulator, ≤ 4 colours.

## DisplayGoldenCase (golden files, see contracts/display-goldens.md)

| Field | Type | Rule |
|---|---|---|
| `id` | `string` | Unique, stable, `<classifierId>/<source>/<name>`; sorted |
| `classifier` | `ClassifierId` | |
| `source` | `'model' \| 'pipeline' \| 'synthetic'` | Model/pipeline cases point at a 001 reference |
| `fixtureId?` | `string` | For model/pipeline cases |
| `locale` | `'en-US' \| 'es'` | FR-021 |
| `form` | `GenderForm` | `es` gendered classifiers: both; otherwise `masculine` |
| `vectors` | `Record<ModelName, [label, score][]>` | Model label order; every score satisfies `Math.fround(s) === s` |
| `nativeLines` | `string[]` | Exactly what the native formatter produced |

`DisplayException`: `'D5-face-shape-slightly-space' | 'D6-empty-or-non-finite'` — the only
transformations applied to `nativeLines` before comparing (FR-024).

## Entitlements (changed from 002)

`EntitlementStatus = 'free' | 'pending' | 'premium'` (006 owns its source).
`premiumEntitlements(source: { get(): EntitlementStatus; subscribe(l): () => void }, catalogue)`
→ `Entitlements`: `isLocked(id) = tier(id) === 'premium' && status !== 'premium'`.

## PickerEntry (changed from 002)

| Field | Change |
|---|---|
| `name` | Plain localized name; no `"* "` prefix (D2) |
| `premium` | **New**: true when the marker is shown (locked premium entry) |
| `accessibilityLabel` | `"<name>, <picker.premium>"` when `premium`, else the name (FR-003, A-3) |
| `locked`, `selected`, `id` | Unchanged |

## PreferenceStore and saved selection

- `PreferenceStore`: `read(key): Promise<string | null>`, `write(key, value): Promise<void>`. Key
  `selectedClassifier`; value a `ClassifierId` (or a test ID).
- **SelectionController state**: `{ selectedId, pendingSavedId: string | null, userHasChosen: boolean }`.

State transitions:

| Event | Condition | Result | Save? |
|---|---|---|---|
| `start(saved)` | saved null / unreadable / unknown ID | `selectedId = 'age'`, no pending | no |
| `start(saved)` | saved known and not locked | `selectedId = saved` | no |
| `start(saved)` | saved known and locked (FR-035) | `selectedId = 'age'`, `pendingSavedId = saved`; premium flow not opened | no |
| `userChose(id)` | `id` locked (FR-005) | unchanged; `openPremium = true` | no |
| `userChose(id)` | unlocked | `selectedId = id`, `userHasChosen = true`, `pendingSavedId = null` | yes (FR-033) |
| `premiumGranted(id)` | 006 FR-028 selects for the user | as `userChose(id)` | yes (FR-039) |
| `entitlementsChanged()` | `pendingSavedId` now unlocked and `!userHasChosen` | `selectedId = pendingSavedId`, pending cleared | no (already saved) |
| `entitlementLost()` | current selection now locked (006 FR-010) | `selectedId = 'age'` | **no** (FR-039) |

A write failure leaves the state as above (FR-034).

## Framing

`framingLines(classifierId, resultLineCount) → FramingKey[]`: `[]` when `resultLineCount === 0`
(FR-031); `['framing.entertainment']`; plus `'framing.ancestry'` when the classifier is `ancestry`.

## AppLocale and gendered locales

`AppLocale = 'en' | 'es'` in 003 (008 widens it). `MESSAGE_TABLES: Record<AppLocale, Partial<MessageTable>>`
with English fallback. `isGenderedLocale(locale)` = some `result.*_feminine` value differs from its
`_masculine` pair in that locale's table (FR-037). With 003's tables: `es` only.

## LivePipeline (changed from 002)

New option `genderedLocale: boolean` and `locale: AppLocale`; `messages` unchanged. Per classified
frame: run models → (if `classifier.gendered && genderedLocale`) choose the form (reuse Gender's raw
output, or run GenderModel2 on the `primaryCropMode` crop) → merge into averaging → `display(averaged,
{ messages, locale, form })`. A form-run failure fails the frame (research A-9). `modelsToLoad(
classifier, genderedLocale)` lists the models to load.
