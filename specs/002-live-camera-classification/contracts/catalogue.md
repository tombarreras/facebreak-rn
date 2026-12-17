# Contract: Classifier Catalogue, Entitlements, Premium Entry Point, Settings

The seams later features plug into. 002 defines them and ships the minimum behind each; 003, 006 and
007 replace the implementations without changing the live screen. Module:
`packages/core/src/classifiers/` and `packages/core/src/live/settings.ts`.

## Catalogue (owned by 003; 002 ships Age only)

```ts
export interface ClassifierDefinition {
  readonly id: string;                       // stable: 'age', later 'ancestry', ...
  readonly nameKey: MessageKey;              // 'classifier.age'
  readonly models: readonly { readonly model: ModelName; readonly cropMode: CropMode }[];
  readonly primaryCropMode: CropMode;        // the drawn box and the crop (FR-014)
  readonly topLabels?: number;               // e.g. Emotions 2 (FR-039)
  display(averaged: ReadonlyMap<ModelName, Readonly<Record<string, number>>>, messages: Messages): string[];
}

export type Catalogue = readonly ClassifierDefinition[];   // picker order (FR-027)
export const DEFAULT_CLASSIFIER_ID = 'age';               // FR-027, 003 FR-034
export const CATALOGUE_002: Catalogue = [AGE];
```

Rules:
- The picker lists the catalogue in array order and always shows the current selection.
- With no saved selection the selection is `DEFAULT_CLASSIFIER_ID`. Persistence is 003's (FR-033 to
  FR-035); 002 keeps the selection in memory.
- Selecting an unlocked entry different from the current one calls `pipeline.setClassifier(...)`,
  which resets averaging and clears the result immediately (US3 AC2, FR-018).

## Entitlements (owned by 006)

```ts
export interface Entitlements {
  isLocked(classifierId: string): boolean;
  subscribe(listener: () => void): () => void;
}
export const NOTHING_LOCKED: Entitlements;   // 002 default
```

`pickerEntries(catalogue, entitlements, selectedId, messages)` → `PickerEntry[]`. Locked entries carry
the premium marker from 003 FR-003 (until 003 defines it: native's `"* "` prefix) in the visible name,
and their accessibility label ends with the localized ", locked, premium" (FR-028).

## Premium entry point (owned by 006)

```ts
export type OpenPremium = () => void;
export function chooseClassifier(currentId: string, chosenId: string, entitlements: Entitlements):
  { readonly selectedId: string; readonly openPremium: boolean };
```

Choosing a locked entry returns `{ selectedId: currentId, openPremium: true }` (FR-029, US3 AC3). The
screen calls `openPremium` if one is provided. In 002 no production entry is locked and the premium
status icon is hidden (FR-034); tests inject a double that counts calls.

## Bottom bar and top bar (FR-033, FR-034)

`bottomBarEntries(state, built)` and `topBarEntries(built)` in `packages/core/src/live/screen-state.ts`
(see data-model.md). `built` is a set of feature flags compiled into the app:
`'gallery' | 'take-picture' | 'share' | 'premium-status' | 'settings'`. Each later feature adds its
flag in the same change that adds its screen, in `src/config/built-features.ts`.

## Settings (owned by 007)

```ts
export interface LiveSettings {
  readonly boxColor: string;        // '#00FF00'
  readonly boxWidthPx: number;      // 5
  readonly textColor: string;       // '#FFFFFF'
  readonly fontScale: number;       // 1.0
  readonly performanceMode: 'fast' | 'accurate';   // 'fast'
  readonly analysisTimeS: number;   // 5
}
export const DEFAULT_LIVE_SETTINGS: LiveSettings;
export interface SettingsSource { get(): LiveSettings; subscribe(listener: () => void): () => void; }
export const CONSTANT_SETTINGS: SettingsSource;   // 002 default
```

The live screen reads settings when it gains focus (Edge Cases: applied on return to the screen) and
passes them to the pipeline; a change of `analysisTimeS` resets it.

## Messages (owned by 008)

```ts
export type MessageKey = 'classifier.age' | 'age.apparent' | 'age.years' | 'age.to' | 'live.noFace' | ...;
export type Messages = (key: MessageKey) => string;
export const EN_MESSAGES: Readonly<Record<MessageKey, string>>;   // contracts/live-screen.md § Strings
```

002 ships English only (`packages/core/src/i18n/en.ts`). 008 adds locales behind the same `Messages`
function and keeps the keys.
