# Contract: Classifier Catalogue, Display Rules, Gender Form, Picker and Entitlements

Core module `packages/core/src/classifiers/` (rules in `rules/`). Replaces 002's
[catalogue.md](../../002-live-camera-classification/contracts/catalogue.md) § Catalogue and § Entitlements;
§ Settings and § Bottom bar there are unchanged. Entities: [data-model.md](../data-model.md).

## Catalogue

```ts
export type ClassifierId =
  | 'ancestry' | 'age' | 'character' | 'character-flaws' | 'emotions' | 'eye-color'
  | 'face-shape' | 'gender' | 'hair-color' | 'hair-style' | 'physical-features';

export interface ClassifierDefinition {
  readonly id: string;                         // ClassifierId in CATALOGUE; free-form in test catalogues
  readonly nameKey: MessageKey;                // 'classifier.hair-color'
  readonly fixedName?: string;
  readonly tier: 'free' | 'premium';
  readonly models: readonly { readonly model: ModelName; readonly cropMode: CropMode }[];
  readonly primaryCropMode: CropMode;
  readonly topLabels?: number;
  readonly gendered: boolean;
  display(averaged: ReadonlyMap<ModelName, Scores>, ctx: DisplayContext): string[];
}

export const CATALOGUE: Catalogue;            // 11 entries, data-model.md order
export const DEFAULT_CLASSIFIER_ID = 'age';
export function modelsToLoad(c: ClassifierDefinition, genderedLocale: boolean): ModelName[];
```

`CATALOGUE_002` is removed; the test catalogue (002 `catalogue=test`) keeps working with `tier` and
`gendered: false` added to its entries.

## Display rules

```ts
export type GenderForm = 'masculine' | 'feminine';
export interface DisplayContext { readonly messages: Messages; readonly locale: AppLocale; readonly form: GenderForm }
export type ScoreVector = readonly { readonly label: string; readonly score: number }[];

export function ancestryLines(v: ScoreVector, ctx: DisplayContext): string[];          // A.1
export function ageLines(v: ScoreVector, ctx: DisplayContext): string[];               // A.2
export function characterLines(v: ScoreVector, ctx: DisplayContext): string[];         // A.3 (both Character models)
export function emotionsLines(v: ScoreVector, ctx: DisplayContext): string[];          // A.4
export function genderLines(v: ScoreVector, ctx: DisplayContext): string[];            // A.4
export function eyeColorLines(v: ScoreVector, ctx: DisplayContext): string[];          // A.5
export function faceShapeLines(v: ScoreVector, ctx: DisplayContext): string[];         // A.6
export function hairColorLines(v: ScoreVector, ctx: DisplayContext): string[];         // A.7
export function hairStyleLines(v: ScoreVector, ctx: DisplayContext): string[];         // A.8
export function physicalFeaturesLines(v: {                                             // A.9
  headwear: ScoreVector; eyebrows: ScoreVector; jaw: ScoreVector; face: ScoreVector }, ctx: DisplayContext): string[];

export function displayName(model: ModelName, label: string, ctx: DisplayContext): string;   // A.10
export function formatPercent(value: number, locale: AppLocale): string;                    // FR-009
export function sortDescending(v: ScoreVector): ScoreVector;                                // FR-010
```

Rules:
- Every function is pure, never throws for finite inputs in [0, 1], and returns at least one line
  (FR-023): Eye Color `result.eyecolor_closed_eyes` ("No eyes detected"), Hair Color
  `result.haircolor_no_hair_detected`, Physical Features
  `result.physicalfeature_no_physical_features_detected`, all others `result.classification_unknown`.
- Arithmetic follows research §2 (float32 where native uses `Float`, double comparisons against
  `Double` literals). Each comparison operator is exactly Appendix A's.
- Gendered labels resolve `result.<base>_masculine` or `_feminine` from `ctx.form`; non-gendered
  classifiers ignore `ctx.form`.
- A label with no A.10 entry renders `result.faceshape_unknown` ("Unknown"), as native's `else` branch.
- The only differences from native text are D5 (space before `(` in Face Shape's `Slightly:` line)
  and D6 (FR-023).

## Gender form

```ts
export function genderFormOf(genderScores: ScoreVector): GenderForm;   // 'feminine' iff top is 'Female' (tie → Female)
export function isGenderedLocale(locale: AppLocale): boolean;          // FR-037, computed from the tables
```

`LivePipeline` (002 contract `live-pipeline.md`) gains options `locale: AppLocale` and
`genderedLocale: boolean`. When `classifier.gendered && genderedLocale`, each classified frame's form
comes from the raw (unaveraged, untrimmed) GenderModel2 output on
`cropFace(frame, face, classifier.primaryCropMode)`; for `gender` that output is the classifier's own
(no second run). Otherwise the form is `masculine` and GenderModel2 is not called (asserted in tests
by counting `classify` calls).

## Entitlements

```ts
export type EntitlementStatus = 'free' | 'pending' | 'premium';
export interface EntitlementStatusSource { get(): EntitlementStatus; subscribe(listener: () => void): () => void }
export function premiumEntitlements(source: EntitlementStatusSource, catalogue: Catalogue): Entitlements;
export const CONSTANT_FREE: EntitlementStatusSource;   // production until 006
```

`isLocked(id)` is true iff the entry's tier is `premium` and the status is not `premium` (FR-003,
US3 AC4: pending stays locked). `subscribe` forwards the source's changes.

## Picker

```ts
export interface PickerEntry {
  readonly id: string;
  readonly name: string;                 // plain localized name
  readonly premium: boolean;             // show the crown marker (locked premium entry)
  readonly accessibilityLabel: string;   // "<name>, premium" when premium, else "<name>"
  readonly locked: boolean;
  readonly selected: boolean;
}
export function pickerEntries(catalogue, entitlements, selectedId, messages): PickerEntry[];
export function chooseClassifier(currentId, chosenId, entitlements): { selectedId: string; openPremium: boolean };  // unchanged
```

`PREMIUM_MARKER` is removed. The message key `picker.locked` is replaced by `picker.premium`
(`"premium"`).

## Framing

```ts
export type FramingKey = 'framing.entertainment' | 'framing.ancestry';
export function framingLines(classifierId: string, resultLineCount: number): FramingKey[];
```

English: `framing.entertainment` = "Just for fun! FaceBreak is astonishingly confident and not
remotely scientific."; `framing.ancestry` = "A guess from a face, not a DNA test." Other specs use
these keys and never their own variants (FR-032).
