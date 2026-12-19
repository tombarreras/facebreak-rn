# Data Model: Settings, Privacy Notice, Licenses, and In-App Review

Types live in `packages/core/src/{settings,review,licenses,privacy}/` unless stated. All stored values
are strings in 003's `preferences.json` (`{"version":1,"values":{…}}`, research A-7).

## SettingKey and stored values (FR-004)

| Setting | Key | Kind | Default (stored) | Allowed stored values | Consumed as |
|---|---|---|---|---|---|
| Box line width | `settings.boxLineWidth` | number | `"5"` | decimal 1–20, ≤ 1 decimal digit, "." separator | `LiveSettings.boxWidthPt` (points, A-6) |
| Box colour | `settings.boxColor` | choice | `"green"` | `ColorKey` | `LiveSettings.boxColor` (hex) |
| Font colour | `settings.fontColor` | choice | `"white"` | `ColorKey` | `LiveSettings.textColor` (hex) |
| Font size | `settings.fontSize` | choice | `"medium"` | `FontSizeKey` | `LiveSettings.fontScale` |
| Performance mode | `settings.performanceMode` | choice | `"fast"` | `fast`, `accurate` | `LiveSettings.performanceMode` |
| Analysis time | `settings.analysisTime` | number | `"5"` | integer 1–30 | `LiveSettings.analysisTimeS` |
| In-app review | `settings.inAppReview` | switch | `"on"` | `on`, `off` | `ReviewTrigger` enabled flag |

`ColorKey` → hex (research §3): `red #FF0000`, `green #00FF00`, `blue #0000FF`, `yellow #FFFF00`,
`black #000000`, `white #FFFFFF`, `darkGray #444444`, `lightGray #CCCCCC`, `cyan #00FFFF`,
`magenta #FF00FF`, `transparent #00000000`. Display order is this order (FR-011, native order).

`FontSizeKey` → multiplier (FR-013): `veryLarge 1.5`, `large 1.25`, `medium 1.0`, `small 0.75`,
`verySmall 0.5`. Display order: very large → very small (native).

Numbers are stored canonically (`"7.5"`, `"12"`), never in a locale form.

## SettingDefinition

```ts
type SettingDefinition =
  | { key; kind: 'number'; default: number; min: number; max: number; decimals: 0 | 1 }
  | { key; kind: 'choice'; default: string; options: readonly string[] }
  | { key; kind: 'switch'; default: boolean };
```

`SETTING_DEFINITIONS` lists the seven in Settings order (contracts/settings-ui.md § Layout).

## SettingsValues (in memory)

`{ boxLineWidth: number; boxColor: ColorKey; fontColor: ColorKey; fontSize: FontSizeKey;
performanceMode: 'fast' | 'accurate'; analysisTime: number; inAppReview: boolean }`

Validation rules:
- **Load** (FR-006): each key is parsed alone. Missing, unparsable, out-of-range, unknown option, or a
  thrown read → that key's default; other keys unaffected. Keys not in the table are ignored.
- **Number entry** (FR-010, FR-015, FR-017; research A-9): input text → `ParseResult`
  (`{ ok: true; value } | { ok: false; reason: 'empty' | 'notNumber' | 'outOfRange' | 'tooManyDecimals' }`).
  Trim; accept `.` or the locale separator; refuse sign, exponent, grouping, >1 decimal digit (width)
  or any decimal (analysis time); then range-check inclusive. Every refusal shows the setting's single
  range message (`settings.boxLineWidth.invalid` / `settings.analysisTime.invalid`).
- **Set** (FR-023, A-10): equal value → no write, no event; otherwise update memory, notify
  subscribers synchronously, write in the background (failure ignored, A-8).

## SettingsController

Implements 002's `SettingsSource`.

| Member | Behaviour |
|---|---|
| `constructor(snapshot: Record<string,string>, writer: PreferenceWriter)` | load rules above |
| `values(): SettingsValues` | current values (Settings screen) |
| `get(): LiveSettings` | converted view for overlay/detector/averaging (cached until a change) |
| `set<K>(key: K, value: SettingsValues[K]): void` | validates; throws `RangeError` on a value that bypassed parsing |
| `subscribe(listener): () => void` | 002 contract |

`LiveSettings` (002) changes: `boxWidthPx` → `boxWidthPt` (A-6); everything else as 002.

## Review prompt state (FR-070 to FR-073)

Persisted: `review.firstLaunchAt`, `review.lastRequestAt` (epoch ms, decimal strings; `lastRequestAt`
absent until the first request). Per session: `appStartAt`, `streak` (0–6).

```ts
interface Clock { now(): number }
interface ReviewStore { firstLaunchAt: number | null; lastRequestAt: number | null; save(patch): void }
const REVIEW_STREAK = 6, HOUR_MS = 3_600_000, START_DELAY_MS = 300_000;
```

### State transitions

| Event | Effect |
|---|---|
| `sessionStarted()` (cold start) | `appStartAt = now`; `streak = 0`; `firstLaunchAt ??= now` (persist); clamp future `firstLaunchAt` / `lastRequestAt` to now and persist (A-12) |
| `classifierChanged()` (a different, unlocked classifier) | `streak = min(streak + 1, 6)`; then evaluate |
| `otherInteraction(kind)` | `streak = 0` |
| background / foreground / rotate | nothing (FR-071) |
| evaluate | request iff `enabled && streak == 6 && now − firstLaunchAt ≥ 1 h && now − appStartAt ≥ 5 min && (lastRequestAt == null \|\| now − lastRequestAt ≥ 1 h)` (clamped values); on request: `streak = 0`, `lastRequestAt = now` (persist), return `{ request: true }` |

`enabled` is read from `SettingsController` at evaluation time. Boundaries are inclusive (60 min and
5 min exactly are allowed; 59 and 4 are not; SC-003).

`otherInteraction` kinds (FR-071): `button`, `settings`, `share`, `gallery`, `takePicture`,
`lensSwitch`, `zoomPan`, `lockedClassifier`, `retry`, `premium`. Only used for test assertions.

## LicenceEntry (generated, FR-050, FR-054)

```ts
interface LicenceEntry {
  id: string;                 // stable slug: `${source}:${name}@${version}` lower-cased
  source: 'npm' | 'android' | 'ios' | 'asset';
  name: string;               // package, Maven group:artifact, pod, or asset title
  version: string | null;     // null for assets without a version
  licence: string;            // SPDX id or known licence name
  text: string;               // full licence or attribution text (non-empty)
  url: string | null;         // homepage / terms / credit link
}
interface LicenceList { version: 1; platform: 'android' | 'ios' | 'js-only'; generatedFrom: string[]; entries: LicenceEntry[] }
```

Rules: `entries` sorted attributions first (FR-051 shown alongside), then by name; deduped on
`source+name+version`; empty `licence` or `text` is a generator error naming the component (FR-053).
`platform: 'js-only'` exists only in `prepare`/Jest builds; `assert-bundled` fails a built APK or
app that has it (contracts/licenses-build.md § Built-app assertion, research A-32).

## AttributionRecord (`assets/attributions.json`, FR-051, FR-052)

```ts
interface AttributionRecord {
  id: string;                     // e.g. "flaticon-crown"
  title: string;                  // "Crown"
  author: string;                 // "Freepik"
  source: string;                 // "Flaticon"
  sourceUrl: string;              // "https://www.flaticon.com/free-icons/crown"
  licence: string;                // "Flaticon Free License (with attribution)"
  credit: string;                 // "Crown icons created by Freepik - Flaticon"
  files?: string[];               // repo-relative globs under assets/
  models?: string[] | '*';        // model names from golden/models.lock.json
}
```

Initial records: `flaticon-crown` (files `assets/images/premium/ic_premium*.png`,
`ic_premium_pending*.png`), `flaticon-face-id` (`assets/images/premium/ic_free*.png`, credit "Face id
icons created by inipagistudio - Flaticon", URL `https://www.flaticon.com/free-icons/face-id`),
`facebreak-models` (`models: '*'`, A-21, Apache-2.0 base weights). Coverage rule: every file under
`assets/` except `attributions.json`, and every model in `golden/models.lock.json`, matches exactly
one record, and every record matches at least one file or model.

## PrivacyNotice (FR-040, FR-041)

```ts
interface PrivacySection { id: 'onDevice' | 'noTracking' | 'network' | 'stored' | 'permissions' | 'contact'; heading: MessageKey; body: MessageKey[] }
const PRIVACY_NOTICE: readonly PrivacySection[];
interface PrivacyConfig { policyUrl: string; contactEmail: string }   // from app config extra
```

Rendering substitutes `{email}` and `{url}`. Same structure for the app and the Pages builder.

## AboutInfo (FR-060)

`{ appName: 'FaceBreak'; version: string; build: string; disclaimer: [framing.entertainment, framing.ancestry] }`;
version/build from `expo-application` (A-15), shown as `Version 1.0.0 (55)`.

## Relationships

`SettingsController` → `SettingsSource` (002 live and 004 still sessions, 005 share snapshot) and →
`ReviewTrigger` (enabled). `ReviewTrigger` ← `ReviewInteractions` (UI) → `ReviewPort` (adapter or fake).
`LicenceList` ← generator ← (lockfile, Gradle report, Pods acknowledgements, `AttributionRecord`s).
`PremiumStatus` row ← 006 `PremiumController` status + `premium.status.*` wording.
