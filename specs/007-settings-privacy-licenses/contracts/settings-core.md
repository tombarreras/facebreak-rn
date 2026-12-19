# Contract: settings core and storage

Core: `packages/core/src/settings/` (`definitions.ts`, `parse.ts`, `convert.ts`, `controller.ts`,
`index.ts`, each with `*.test.ts`). Exported from `@facebreak/core`. Pure TypeScript (Principle II).
Data shapes: [data-model.md](../data-model.md).

## API

```ts
export type ColorKey = 'red' | 'green' | 'blue' | 'yellow' | 'black' | 'white' | 'darkGray' | 'lightGray' | 'cyan' | 'magenta' | 'transparent';
export type FontSizeKey = 'veryLarge' | 'large' | 'medium' | 'small' | 'verySmall';
export type PerformanceModeKey = 'fast' | 'accurate';
export type SettingName = 'boxLineWidth' | 'boxColor' | 'fontColor' | 'fontSize' | 'performanceMode' | 'analysisTime' | 'inAppReview';

export const COLOR_KEYS: readonly ColorKey[];            // FR-011 order
export const COLOR_HEX: Readonly<Record<ColorKey, string>>;
export const FONT_SIZE_KEYS: readonly FontSizeKey[];      // veryLarge → verySmall
export const FONT_SCALE: Readonly<Record<FontSizeKey, number>>;
export const SETTING_DEFINITIONS: Readonly<Record<SettingName, SettingDefinition>>;
export const SETTINGS_STORAGE_KEYS: Readonly<Record<SettingName, string>>; // 'settings.boxLineWidth', …
export const DEFAULT_SETTINGS: SettingsValues;

export type NumberParse = { ok: true; value: number } | { ok: false; reason: 'empty' | 'notNumber' | 'outOfRange' | 'tooManyDecimals' };
/** FR-010, FR-015, A-9. `decimalSeparator` is the locale's ("." or "," or other). */
export function parseNumberSetting(name: 'boxLineWidth' | 'analysisTime', text: string, decimalSeparator: string): NumberParse;

/** FR-006: per-key load with defaults; ignores unknown keys. */
export function loadSettings(snapshot: Readonly<Record<string, string>>): SettingsValues;
export function serializeSetting<K extends SettingName>(name: K, value: SettingsValues[K]): string;
/** FR-007: what the overlay, detector and averaging consume. */
export function toLiveSettings(values: SettingsValues): LiveSettings;

export interface PreferenceWriter { write(key: string, value: string): Promise<void> }
export class SettingsController implements SettingsSource {
  constructor(snapshot: Readonly<Record<string, string>>, writer: PreferenceWriter);
  values(): SettingsValues;
  get(): LiveSettings;
  set<K extends SettingName>(name: K, value: SettingsValues[K]): void;
  subscribe(listener: () => void): () => void;
}
```

`LiveSettings.boxWidthPx` is renamed `boxWidthPt` everywhere (002 overlay, 004 still overlay, 005
snapshot and composer: `strokeWidth = boxWidthPt × scale`). `CONSTANT_SETTINGS` stays for tests.

## Jest cases (SC-003)

- Defaults equal the US1 AC1 list; `toLiveSettings(DEFAULT_SETTINGS)` equals 002's
  `DEFAULT_LIVE_SETTINGS` apart from the renamed width field.
- Width: `"abc"`, `""`, `"   "`, `"0"`, `"0.9"`, `"20.1"`, `"50"`, `"-5"`, `"+5"`, `"1e1"`, `"7.55"`,
  `"1,000"` refused with the right reason; `"1"`, `"20"`, `"7.5"`, `"7,5"` (separator `,`), `" 12 "`,
  `"05"` accepted; `"7,5"` with separator `.` refused.
- Analysis time: `"1"`, `"30"`, `"10"` accepted; `"0"`, `"31"`, `"2.5"`, `"2,5"`, `""`, `"x"` refused.
- Load: each key corrupt alone → only it defaults; an unknown key and a removed option → default; a
  stored `"7.55"` or `"NaN"` → default; unknown extra keys ignored; a snapshot built after a locale
  change (no labels involved) reads the same.
- Controller: set → `get()` changes and listeners fire once; same value → no write and no event;
  writer rejection → value kept; subscribe/unsubscribe.
- Every colour and size key maps to its hex/multiplier.

## Adapter

`src/adapters/storage/file-preferences.ts` (003) adds:

```ts
/** Synchronous whole-file read for start-up (A-8). Missing or invalid file → {}. Never throws. */
readAllSync(): Record<string, string>;
```

with Jest cases for missing, corrupt, wrong-version and valid files.

`src/ui/app-services.ts` builds one `SettingsController` from `readAllSync()` and the store, and
passes it as `settings` to the live and still environments (replacing `CONSTANT_SETTINGS`). The
decimal separator helper lives in `src/adapters/locale/decimal-separator.ts`.
