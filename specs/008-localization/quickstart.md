# Quickstart: validating Localization (008)

How to prove the feature works. Shapes: [data-model.md](data-model.md); APIs and flows:
[contracts/](contracts/). Dev machine is Windows: device flows (Android and iOS) run in CI.

## 1. Prerequisites

- `npm ci` (adds `expo-localization` 58.0.5; devDependencies `cldr-core` 49.0.0,
  `cldr-numbers-full` 49.0.0, `opencc-js` 1.4.2).
- For re-imports only: a read-only checkout of `tombarreras/facebreak` (locally
  `C:\projects\tombarreras\facebreak`, commit `21efe0f4…`). CI never needs it: records carry the
  native evidence.

## 2. Generate and check the catalogue (local, Windows)

| Step | Command | Expected |
|---|---|---|
| CLDR table | `npm run i18n:cldr` | `cldr-data.ts` unchanged on a second run; header says CLDR 49.0.0 |
| Import | `npm run i18n:import -- --native C:/projects/tombarreras/facebreak` | exit 0; summary lists 459 translatable names = imported + fragments + retired + superseded; 50 record files |
| Determinism (SC-003) | run the import again; `git status --porcelain i18n packages/core/src/i18n` | empty |
| Status (FR-026) | `npm run i18n:status` | per-locale table; after the translation batches: 0 unmarked identical for pcm, fil, ha, mt (SC-004) and every other locale |
| Checks (FR-030) | `npx jest packages/core/src/i18n scripts/i18n eslint-rules` | pass; `artifacts/i18n-report.json` written |
| Seeded failure (US7 AC2) | change `{n}` to `{x}` in one `i18n/locales/fr.json` plural entry and delete one key from `sw.json`, run the suite | fails with `fr settings.analysisTime.value: renamed placeholder {n}` and `sw <key>: missing`; revert |
| Lint (US7 AC3) | add `<Text>Hello</Text>` to a screen, `npm run lint` | `facebreak/no-literal-ui-text` at that file:line; revert |
| Gate | `npm run verify:fast` | green (typecheck, lint, Jest incl. catalogue suite, release guard units) |

## 3. Core behaviour spot checks (Jest names to look for)

- `resolveLocale` vectors (contracts/localization-core.md § Matching): Basque→Spanish, `es-MX`→`es`,
  `ar-EG`, legacy codes, all Chinese variants on both platforms, unsupported → `en` (US1 AC4–5).
- `formatPercent(0.45, 'fr')` = `45 %` with U+202F (US1 AC3); `ja`, `ar` (Arabic-Indic digits),
  `en`/`es` equal to 003's display goldens.
- `settings.analysisTime.value` renders `1 second` / `2 seconds` in `en`, and every required
  category in `ar` (six), `pl`, `ru`, `lt`, `lv` and `mt`.
- `messagesFor('sw')` for a fallback-marked key returns English, never the key (US3 AC3).
- US6: for each locale, feminine vs masculine lookups; identical locales give identical output.
- `pseudoLocalize` keeps placeholders and expands ≥ 40 %.
- Age line in `ja`, `ar`, `de` equals the native concatenation over native fragments (FR-005).

## 4. Device flows (CI, both platforms)

Push the branch; the CI gate runs the device lanes. Flows ([contracts/test-launch.md](contracts/test-launch.md)):

| Flow | Proves |
|---|---|
| `locale-japanese` | US1 AC1, FR-033 (CJK), Premium and Settings in Japanese |
| `locale-arabic` | US2 AC1–2, FR-033 (RTL), Arabic-Indic digits, mirrored positions |
| `locale-pseudo` | US7 AC4, SC-007 (full pseudo text visible; screenshots in artifacts) |
| `locale-portuguese-permission` | US3 AC1 |
| `locale-korean-share-failure` | US4 AC1, SC-005 |
| `locale-hebrew-per-app` | US5 AC1 via the real per-app language on each OS |
| `locale-italian-gender` | US6 AC1 |

Expected: all pass on Android and iOS in the same run (SC-006). Also expected in that run:
`release-guard` passes on the production bundles (no `en-XA`/`ar-XB`), the `build-android` and
`build-ios` checks confirm the generated locale lists, and the re-recorded `rtl` share reference
matches (A-13).

## 5. Manual spot checks (optional, after merge)

- Android 13+ device: Settings › Apps › FaceBreak › Language lists exactly 51 languages (US5 AC2);
  switching to Arabic while the app is open updates text on return and mirrors after one restart.
- iOS: Settings › FaceBreak › Language lists the same set; the camera prompt is in the chosen language.
- A Chinese (Simplified) device shows the reviewed `zh-Hans` text; a Taiwan device shows `zh-Hant`.

## 6. Recording results

Add the CI run id and outcome per flow to research.md § Validation log (as 005–007 did), and each
translation batch review to § Delegated reviews.
