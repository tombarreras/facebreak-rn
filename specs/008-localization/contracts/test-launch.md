# Contract: Test launch arguments and Maestro flows (FR-033, Principle V)

## Launch arguments (test builds only)

| Argument | Values | Default | Effect |
|---|---|---|---|
| `locale` (003, widened) | any `SHIPPED_LOCALE_TAGS` tag, `en-XA`, `ar-XB`, or a raw OS-style list `ar-SA,en` | absent → device list | replaces the OS preferred list given to `resolveLocale` (so `ar-SA` exercises matching) |

Production ignores it (stub). The parser rejects unknown values with 001's launch-argument error
screen. The diagnostics strip (test builds) adds `locale=<resolved tag> dir=<ltr|rtl>
gendered=<bool>`.

## Flows (`e2e/flows/`, fake camera, iOS and Android)

| Flow | Story | Setup | Asserts |
|---|---|---|---|
| `locale-japanese.yaml` | US1, FR-033 | `locale: ja`, fixture with Emotions references | picker label, bottom-bar labels, Age and Emotions lines equal `e2e/flows/expected-lines.json` `ja` entries (computed by `golden:e2e-lines` for `ja`); Japanese percent format; Premium screen title/buttons; Settings group titles |
| `locale-arabic.yaml` | US2, FR-033 | `locale: ar-SA` (matches `ar`) | diagnostics `locale=ar dir=rtl`; premium status icon x > settings gear x (point bounds); bottom-bar order reversed (gallery/live/take-picture bounds); result line right-aligned (right edge near screen right) with Arabic-Indic digits; picker, Premium, Settings titles in Arabic |
| `locale-pseudo.yaml` | US7 AC4, SC-007 | `locale: en-XA` | every covered control's text matches `^\[.*\]$`-style full pseudo text incl. closing `]`; screenshots per screen saved to artifacts; no un-bracketed visible text on covered screens except the camera fixture and numbers |
| `locale-portuguese-permission.yaml` | US3 AC1 | `locale: pt`, `cameraPermission: denied` | permission message and "ask again"/"open settings" action in Portuguese |
| `locale-korean-share-failure.yaml` | US4 | `locale: ko`, 005's failing share target | Korean `share.failed` banner; no text matching `Exception\|Error\|[A-Za-z]{4,}` in the banner except `FaceBreak` |
| `locale-hebrew-per-app.yaml` | US5 | no `locale` argument; per-app language set to Hebrew by the platform: Android harness runs `adb shell pm clear <appId>` then `adb shell cmd locale set-app-locales <appId> --locales he` before launch (Android 13+ emulator; the launch has no clearState, which would clear the per-app language, research A-52); iOS launch arguments `-AppleLanguages (he)` | diagnostics `locale=he dir=rtl`; Hebrew settings title; mirrored gear position |
| `locale-italian-gender.yaml` | US6 AC1 | `locale: it`, fixture `emotions/pipeline-01` (clear Female; A-15) | Italian feminine wording for Emotions (or Character when a qualifying fixture exists), from `expected-lines.json` |

Per-flow device setup (Android `set-app-locales`) is declared in the flow header comment
`# device-setup: app-locales=he` and executed by `scripts/verify/device/android-e2e-driver.ts`
before the flow; the iOS driver passes the launch arguments. Expected result lines come from
`e2e/flows/expected-lines.json`, as in 003's `classifiers-spanish.yaml`: `golden:e2e-lines` gains
entries for `ja`, `ar` and `it`, the flows copy those strings (with a header comment naming the
entry), and `golden:e2e-lines --check` plus a new case in `tests/repo/e2e-flows.test.ts` fail when a
flow's asserted text differs from the computed entry. UI strings asserted in flows are checked the same
way against the generated tables.

US5 AC3 (change language while running) is covered by a Jest test of `LocalizationProvider` with a
mocked `useLocales` change, plus the pipeline's `setLocalization` unit test; the OS restart path is the
platform's.
