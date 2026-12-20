# Contract: Settings, About, Licenses screens and strings

All screens are thin: they render core values and call core functions. Dark theme as the rest of the
app. Every row has `accessibilityRole` (`button` or `switch`), a label, and its value in
`accessibilityValue`/label (FR-018). Headers use `accessibilityRole="header"`.

## Routes (expo-router)

| Route | File | Screen |
|---|---|---|
| `/settings` | `app/settings/index.tsx` | Settings list |
| `/settings/privacy` | `app/settings/privacy.tsx` | Privacy notice (contracts/privacy.md) |
| `/settings/licenses` | `app/settings/licenses.tsx` | Licence list |
| `/settings/license/[id]` | `app/settings/license/[id].tsx` | One entry: name, version, licence, full text (FR-054) |
| `/settings/about` | `app/settings/about.tsx` | About |

Each has a Back control (`<screen>-back`) and supports the system back gesture/button.

## Entry points (FR-001, SC-008, A-26)

- Live screen top bar, end corner: gear button `settings-button` (002 `topBarEntries` `settings`;
  `BUILT_FEATURES` gains `settings`).
- Still screen top bar, end corner: the same button. 004's `opened` event with `route: 'settings'`
  is dispatched before navigating, so the return re-classifies (004 §9).
- Both report `interaction('settings')` to the review trigger.

## Layout (FR-002, FR-003; groups follow native categories)

| Group header | Row testID | Row title | Value shown | Action |
|---|---|---|---|---|
| Display | `settings-box-line-width` | Box line width | `5` | number dialog |
| | `settings-box-color` | Box color | `Green` | choice dialog |
| | `settings-font-color` | Font color | `White` | choice dialog |
| | `settings-font-size` | Font size | `Medium` | choice dialog |
| Face Detection | `settings-performance-mode` | Performance mode | `Fast and accurate` | choice dialog |
| Prediction | `settings-analysis-time` | Analysis time | `5 seconds` | number dialog |
| Premium Status | `settings-premium-status` | Premium Status | 006 `premium.status.*` | `openPremium()` (006 A-27) |
| Privacy | `settings-in-app-review` | In-App review | switch | toggles `inAppReview` |
| | `settings-privacy` | Privacy notice | — | `/settings/privacy` |
| About | `settings-licenses` | Open source licenses | — | `/settings/licenses` |
| | `settings-about` | About FaceBreak | — | `/settings/about` |

No GDPR, consent, Usage data or Personalized ads row exists in any build or locale (FR-003, SC-007);
a Jest test asserts the rendered row set equals this table.

## Dialogs (A-27)

- Choice: modal `settings-dialog`, rows `settings-option-<key>` (e.g. `settings-option-red`,
  `settings-option-veryLarge`, `settings-option-accurate`) with `accessibilityState.selected`.
  Tapping a row saves (FR-023) and closes. `settings-dialog-cancel` closes without change.
- Number: modal `settings-dialog` with `settings-number-input` (`keyboardType` `decimal-pad` for
  width, `number-pad` for analysis time; initial text is the current value in the locale's format),
  `settings-number-ok`, `settings-number-cancel`. OK parses with the locale separator; a refusal keeps
  the dialog open, shows `settings-number-error` (range message), announces it once via 002's
  announcement helper (FR-017, 002 FR-042), and keeps the previous value; success saves and closes.

## About (FR-060, FR-061)

`about-app-name` ("FaceBreak"), `about-version` ("Version 1.0.0 (55)"), `about-disclaimer`
(003 `framing.entertainment` then `framing.ancestry`, as 003 FR-032 places them),
`about-privacy` → `/settings/privacy`, `about-licenses` → `/settings/licenses`.

## Licenses list (FR-050 to FR-054)

`FlatList` from the bundled `LicenceList`; attributions first under header "Credits", then
"Open source components". Row `license-<id>` shows name, version and licence; detail shows
`license-detail-name`, `license-detail-version`, `license-detail-licence`, `license-detail-text`
(selectable, scrollable), and `license-detail-link` when `url` exists (system browser).

## Strings (English; keys added to `APP_MESSAGE_KEYS`, translations by 008)

| Key | English |
|---|---|
| `settings.title` | Settings |
| `settings.open` | Settings (accessibility label of the gear) |
| `settings.group.display` | Display |
| `settings.group.detection` | Face Detection |
| `settings.group.prediction` | Prediction |
| `settings.group.premium` | Premium Status |
| `settings.group.privacy` | Privacy |
| `settings.group.about` | About |
| `settings.boxLineWidth.title` | Box line width |
| `settings.boxLineWidth.summary` | Line width of the rectangle surrounding the face |
| `settings.boxLineWidth.invalid` | Enter a number from 1 to 20, with at most one decimal place. |
| `settings.boxColor.title` | Box color |
| `settings.boxColor.summary` | Color of the rectangle surrounding the face |
| `settings.fontColor.title` | Font color |
| `settings.fontColor.summary` | Font color used for the artificial intelligence's amazing analysis of the face |
| `settings.fontSize.title` | Font size |
| `settings.fontSize.summary` | Font size used for the artificial intelligence's astonishingly accurate analysis of the face |
| `settings.performanceMode.title` | Performance mode |
| `settings.performanceMode.summary` | Whether to be fast and accurate or slow and unbelievably accurate |
| `settings.performanceMode.fast` | Fast and accurate |
| `settings.performanceMode.accurate` | Slow and even more accurate |
| `settings.analysisTime.title` | Analysis time |
| `settings.analysisTime.summary` | Number of seconds to spend analyzing live video of the face. Large numbers give more stable results, while small numbers give results that update more frequently. |
| `settings.analysisTime.value` | {n} seconds |
| `settings.analysisTime.invalid` | Enter a whole number of seconds from 1 to 30. |
| `settings.inAppReview.title` | In-App review |
| `settings.inAppReview.summary` | Allow this app to ask you for a review, if you have not done so yet |
| `settings.privacy.title` | Privacy notice |
| `settings.licenses.title` | Open source licenses |
| `settings.licenses.summary` | All of the cool free stuff that made this app possible |
| `settings.about.title` | About FaceBreak |
| `settings.color.<key>` | Red, Green, Blue, Yellow, Black, White, Dark Gray, Light Gray, Cyan, Magenta, Transparent |
| `settings.fontSize.<key>` | Very Large, Large, Medium, Small, Very Small |
| `settings.dialog.ok` / `.cancel` | OK / Cancel |
| `common.back` | Back (if not already present) |
| `about.version` | Version {version} ({build}) |
| `licenses.credits` | Credits |
| `licenses.components` | Open source components |
| `licenses.version` | Version {version} |
| `licenses.viewSource` | View source |

The colour, size and mode labels and the native titles/summaries have Spanish text in the native
`values-es/strings.xml`; 007 imports those into the `es` table (A-23). The privacy keys are listed
in contracts/privacy.md.
