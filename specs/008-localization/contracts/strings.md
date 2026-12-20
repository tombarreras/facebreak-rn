# Contract: Keys added or changed by 008, and translation rules

English wording below is new text owned by this spec (FR-015 restructuring, FR-024, FR-027); it is
reviewed under "Delegated reviews" in [research.md](../research.md). Every other key keeps the English
its feature spec owns.

## New keys

| Key | English | Replaces |
|---|---|---|
| `result.age.single` | `Apparent age: {age}` | `apparent_age` + " " + age (rules/age.ts) |
| `result.age.range` | `Apparent age: {age} years ({min} to {max})` | concatenation in rules/age.ts |
| `picker.premiumLabel` | `{name}, premium` | `${name}, ${messages('picker.premium')}` (picker.ts) |
| `a11y.result` | `{classifier}. {lines}` | template in pipeline.ts / still/classify.ts |
| `a11y.lineSeparator` | `. ` | `.join('. ')` |
| `permission.denied.bodyWithGallery` | `Camera access is off, so live analysis can't run. You can still analyse photos from your gallery.` | UI concatenation in PermissionScreens.tsx |
| `permission.blocked.bodyWithGallery` | `Camera access is off, so live analysis can't run. To turn it on, allow camera access for FaceBreak in Settings. You can still analyse photos from your gallery.` | UI concatenation in PermissionScreens.tsx (blocked state; added in implementation, research A-34) |
| `permission.ios.cameraUsage` | (002's `CAMERA_USAGE_DESCRIPTION`, unchanged) | constant in app.config.ts; per-locale via Expo `locales` |
| `privacy.translationNote` | `This translation is provided for convenience. If it differs from the English notice, the English notice applies.` | — (shown only when the active locale is not English) |
| `error.startup` | `FaceBreak couldn't start. Close the app and open it again.` | the error code and exception text shown by `FrameSourceErrorScreen` (errors audit, FR-024; research A-40) |
| `common.direction.back` | (none, accessibility only: `Back`) | — only if an icon-only back control lacks a label (audit) |

Errors audit (FR-024): every `Alert`, banner, toast and error screen in `src/ui/**` and `app/**`
reads a catalogue key; any developer text (exception message, code) goes only to the local log. The
implement stage lists the audited call sites in research.md; new keys found necessary follow the
same table format, added here first (Principle I).

## Changed keys

| Key | Before | After |
|---|---|---|
| `settings.analysisTime.value` | `{n} seconds` | `{n, plural, one {# second} other {# seconds}}` |
| `share.header` | English template only | value per locale derived from native `brought_to_you_by` (research §3) |

## Native mapping summary (research §2, A-7, A-20)

- `key`: all `result.*` and `classifier.*` (as 003), 007 settings labels/colours/sizes/modes,
  `pref_privacy_in_app_reviews_*`, `pref_category_privacy`, `ok`→`common.ok`, `back_button_text`→
  `premium.back`, `purchase_premium_button_text`→`premium.purchase`, `send_to_title`→
  `share.chooserTitle`, `failed_to_share_image_exception`→`share.failed`, premium status lines,
  `message_purchase_canceled`→`premium.outcome.canceled`, `product_info_unavailable`→
  `premium.price.unavailable`, `toggle_turn_on/off`→`lens.front/back` (only if the English meaning
  matches; else superseded), each with an `englishDiffers` note where the wording differs.
- `fragment`: `apparent_age`, `years`, `to`, `brought_to_you_by`.
- `exclude: 'retired'`: A-20's list.
- `exclude: 'superseded'`: native exception toasts and activity labels the rewrite replaced; each names
  the replacing key or "no surface".

The final map is code (`scripts/i18n/native-map.ts`) reviewed under "Delegated reviews"; this list is
the starting point, not a second source.

## Translation rules (FR-011, FR-022, FR-023, FR-025)

- `FaceBreak` is never translated, transliterated or inflected; placeholders `{…}` and plural syntax
  are copied exactly; `#` stays inside plural branches.
- Glossary terms (`i18n/glossary.json`) are used verbatim: classifier names as the native app shows
  them in that locale, "Premium" as native's premium strings render it.
- Tone: humorous English stays humorous (premium descriptions, settings summaries, the
  entertainment line); permissions, purchases, privacy and errors are plain and precise.
- No exception names, codes or English fragments in any non-English value (SC-005).
- Regional English (`en-AU`, `en-GB`, `en-US`): new keys fall back to `en` (parent) unless a regional
  spelling differs (e.g. `en-US` "analyze" vs `en` "analyse"), in which case the regional record gets a
  value (spec Assumption "Regional English").
- `identicalToEnglish` reasons: `loanword`, `proper noun`, `brand`, `number/punctuation`,
  `same in this language`.
