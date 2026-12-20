# Contract: Automated localization checks (FR-030, FR-031, FR-032, FR-034)

All run inside 001's gate: Jest and lint in every tier (`verify:fast`, CI `static`), release guard on
production bundles, Maestro in the device lanes. No new verify check id is needed.

## Catalogue suite (Jest)

`packages/core/src/i18n/catalogue.check.test.ts` (core-only data: generated tables, English, CLDR) and
`scripts/i18n/records.check.test.ts` (records, native evidence, report). Failure messages always start
`<tag> <key>:`.

| # | Fails when | Requirement |
|---|---|---|
| C1 | a key in `MESSAGE_KEYS` has no value in a shipped locale's record and no `fallback` mark (a regional child counts its parent's value for keys it inherits by design: new keys in `en-*`, `ar-EG`) | FR-010, FR-030, SC-002 |
| C2 | a record has a key not in `MESSAGE_KEYS` | FR-030 |
| C3 | a value is empty or whitespace | FR-030 |
| C4 | placeholder names/kinds differ from English (`missing {x}`, `extra {y}`, `renamed`) | FR-030 |
| C5 | a plural message lacks a category `requiredCategories(language)` lists, or has one the language does not use (`=N` allowed) | FR-014, FR-030 |
| C6 | a message does not parse | FR-015 |
| C7 | English contains `FaceBreak` and the value does not, or the value contains a translated/transliterated brand from the glossary deny list | FR-011 |
| C8 | committed `tables/*.ts` or `locale-data.ts` differ from a fresh build of the records | FR-001 |
| C9 | `origin: native` value ≠ native evidence; `derived` value ≠ template over evidence | SC-001, FR-005 |
| C10 | `machine`/`derived` entry not `reviewed` | FR-023 |
| C11 | `identicalToEnglishUnmarked > 0` for any locale (report written first; pcm/fil/ha/mt named in the message) | FR-025, FR-026, SC-004 |
| C12 | `genderedForms` in `locale-data.ts` ≠ `isGenderedTable(table)`; or a non-gendered locale renders feminine ≠ masculine | FR-021, US6 AC2 |
| C13 | `SHIPPED_LOCALE_TAGS` ≠ folder map + `en` + `zh-Hans`; a native folder unmapped | FR-002 |
| C14 | CLDR table lacks a shipped language, or en/es percent output ≠ 003 display goldens | FR-012 |
| C15 | a non-English value contains exception-like text (`Exception`, `Error:`, stack-frame patterns) | FR-024, SC-005 |
| C16 | `pseudoLocalize(EN)` changes placeholders or expands less than 40 % (min +4 chars) | FR-032 |

## Import tests (Jest, fixture native tree)

Determinism (SC-003), unmapped string → exit 2, retired never written, conflict → kept + exit 1 +
report line, folder → tag mapping incl. `b+fil`, `in`, `iw`, `no`, `ar-rEG`, `zh`; escapes and
comments (spec Edge Cases); combined template derivation in a locale with different word order.

## Lint rule `facebreak/no-literal-ui-text`

Scope: `app/**/*.tsx`, `src/**/*.tsx`; excluded: `src/testing/**`, `**/*.test.tsx`,
`**/test-support/**`. Reports `file:line:col` with the literal.

Flags:
- `JSXText` with any letter (`\p{L}`), after trimming;
- string or template literals with a letter in attributes `accessibilityLabel`, `accessibilityHint`,
  `aria-label`, `title`, `placeholder`, `label`, `headerTitle`, `alt`;
- the first two arguments of `Alert.alert`, the first of `ToastAndroid.show(…)` and
  `AccessibilityInfo.announceForAccessibility(…)`;
- `{x.message}` or `String(x)` as a JSX child or in the attributes above, where `x` is a caught error
  (FR-024);
- `numberOfLines` on a `Text` without a trailing `// i18n-clip-ok: <reason>` comment (A-17).

Allowed: entries of `eslint-rules/ui-text-allow.json` (`FaceBreak`, `•`, `·`, `/`, `%`), `testID`
and `nativeID` values, `style` objects. Tests: `eslint-rules/no-literal-ui-text.test.ts` with
`RuleTester` (valid and invalid cases for each bullet).

## Release guard

Surface `pseudo-locales` ([platform-and-ui.md](platform-and-ui.md)); the existing release-guard tests
gain a case proving a bundle containing `ar-XB` fails.

## Maestro

Flows in [test-launch.md](test-launch.md), registered in `tests/repo/e2e-flows.test.ts` with both
platforms.
