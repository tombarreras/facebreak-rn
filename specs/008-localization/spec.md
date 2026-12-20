# Feature Specification: Localization

**Feature Branch**: `008-localization`

**Created**: 2026-11-25

**Status**: Draft

**Input**: User description: "Carry over all 49 native locales and their existing translations through a repeatable, automated import from the native Android string resources; English fallback; locale-aware percent formatting; right-to-left layout; the gendered string sets; iOS and Android per-app language; localized error messages; a decision on weak translations; automated checks (catalogue completeness, placeholder and plural parity, no hard-coded UI strings), a pseudo-locale, and Maestro smoke flows in an RTL and a CJK locale."

## Overview

The native app (Android 1.54) ships 459 translatable strings in 49 locale folders plus default English
(inventory §7). This feature makes sure the rewrite speaks every one of those languages on day one, on both
iOS and Android, without anyone re-typing a translation. It owns:

- the **string catalogue** (every user-facing string, keyed, per locale) and the **import** that fills it from
  the native resources;
- how a locale is chosen, how gaps fall back to English, and how percentages are formatted;
- right-to-left (RTL) layout;
- the masculine/feminine string sets (the *selection* logic lives in spec 003);
- per-app language on iOS and Android;
- translation of the new strings that specs 002–007 introduce, and the policy for weak translations;
- the automated checks that keep all of the above from regressing.

It does not own the English wording of any feature's copy (each feature spec owns its own text), the
classifier display rules (003), or store-listing text (a release task, see Assumptions).

### Native behaviour being matched (inventory §1, §7, §8)

- 49 locale folders: ar, ar-rEG, b+fil, b+pcm, bg, bn, bs, ca, cs, de, el, en-rAU, en-rGB, en-rUS, es, et,
  fa, fi, fr, ha, hi, hr, hu, in, it, iw, ja, jv, ko, lt, lv, mt, nl, no, pl, pt, ro, ru, sk, so, sq, sr, sv,
  sw, th, tr, uk, ur, vi, zh. Each contains all 459 translatable strings.
- "FaceBreak" is not translatable.
- Locale follows the device language; there is no in-app language choice.
- Percentages are locale-aware whole numbers (`NumberFormat.getPercentInstance()`).
- Gendered strings: 45 `_masculine` / `_feminine` pairs exist in every locale, but only "es" uses the feminine
  set (chosen by running the Gender model); every other locale always shows the masculine set.
- Not localized: hard-coded English error toasts (shown as "<message>: <exception>"), "FaceBreak" in the share
  header, and the Play product title/description.
- Strings still identical to English: pcm 408, fil 130, ha 53, mt 32; most others 0–26 (mostly loanwords).
- The native manifest does not declare RTL support, so RTL languages get left-to-right layouts with
  translated text.
- Native strings contain no format placeholders and no plurals; sentences such as "Apparent age: N years
  (min to max)" and the share header are built by concatenating fragments in code.
- The `zh` folder contains Traditional Chinese text and is served to every Chinese-language device.

## Clarifications

### Session 2026-12-19

- Q: Who performs the reviews this spec assigns to the maintainer (combined-fragment messages, machine translations, loanword confirmations, the Simplified Chinese pass)? → A: The coding agent, under the constitution's "Delegated reviews" rule; each review is recorded in this feature's research.md under "Delegated reviews" (what was reviewed, what was checked, the decision) so the maintainer can spot-check after merge. (answered from the constitution v1.3.0, "Delegated reviews")
- Q: Must re-translated weak-locale entries (FR-025) and reviewed fixes still equal the native text for SC-001? → A: No. SC-001 applies to entries whose origin is still native import; entries replaced by a reviewed re-translation or fix are excluded from the native-equality check and reported by origin. (answered from this spec's own FR-007, FR-023 and FR-025, which already allow replacing native text)
- Q: When a re-import finds that the native text changed for an entry that was edited after import, what happens? → A: The edited entry is kept unchanged; the import lists every such conflict (locale, key, old native text, new native text, current value) and exits with a non-zero status. Entries whose origin is still native import are updated without a report. (answered from the skill's recommended option; native has no import)
- Q: Where do the per-locale percent and number formats come from: the runtime's `Intl` or a fixed table? → A: A committed per-locale table generated from a pinned Unicode CLDR release (pattern, spacing, symbol position, default digits), applied by the platform-free core without `Intl`, as 003 already does for en and es, so Node and Hermes on iOS and Android give identical text. (answered from spec 003 research §3 and this spec's "Percent reference" assumption)
- Q: Which language tags do the two pseudo-locales use? → A: `en-XA` (accented, expanded, left-to-right) and `ar-XB` (right-to-left), Android's standard pseudo-locale tags, on both platforms, present only in development and test builds. (answered from Android platform convention; native declares no pseudo-locales)

## User Scenarios & Testing *(mandatory)*

All Independent Tests run against the fake camera / injected frames from spec 001 (Principle III), with the
app's language forced per test. Every story's primary scenario is covered by a Maestro flow that runs on
both iOS and Android (Principle V) inside the verification gate defined by spec 001.

### User Story 1 - Use the app in my own language (Priority: P1)

A user whose device (or per-app language) is set to any of the 49 supported locales opens FaceBreak and sees
every screen, button, setting, message and classifier result in that language, exactly as the native app
showed it, with percentages written the way their locale writes them.

**Why this priority**: Existing Play users get this app as an update. Losing their language would be an
immediate, visible regression for a large share of the install base, and the constitution requires parity.

**Independent Test**: Force the app language to Japanese, inject a fixed face image through the fake camera
with Age then Emotions selected, and check that the controls, the classifier names and the result lines all
match the imported Japanese strings and that percentages use the Japanese percent format. Repeat the same
check in Jest for every locale by rendering the catalogue entries and formatted results without a device.

**Acceptance Scenarios**:

1. **Given** the app language is Japanese and the fake camera supplies the reference face, **When** the live
   screen classifies with Emotions, **Then** the classifier picker, the bottom-bar controls and both result
   lines are shown in Japanese, and the percentages are formatted for Japanese.
2. **Given** the app language is any of the 49 imported locales, **When** any string the native app had is
   displayed, **Then** its text equals the native translation for that locale after the import's escaping
   rules are applied.
3. **Given** the app language is French, **When** a result reads 45 percent, **Then** it is shown in the
   French percent format (e.g., "45 %" with the locale's spacing), not "45%".
4. **Given** the device is set to a regional variant the app does not list (for example Spanish (Mexico) or
   Arabic (Saudi Arabia)), **When** the app opens, **Then** it uses the base language (Spanish, Arabic).
   **Given** Arabic (Egypt), **Then** it uses the dedicated ar-EG translation.
5. **Given** the device is set to a language FaceBreak does not support, **When** the app opens, **Then** it is
   shown in English.

---

### User Story 2 - Right-to-left languages read naturally (Priority: P1)

A user whose language is Arabic, Persian, Hebrew or Urdu sees the whole interface mirrored: controls flow from
the right, text is right-aligned, directional icons point the right way, and results that mix numbers,
percent signs and Latin text read in the correct order.

**Why this priority**: Four shipped locales are RTL. The native app never mirrored its layout; the rewrite
should not carry that defect into a new iOS listing.

**Independent Test**: Force the app language to Arabic, inject the reference face through the fake camera,
and check mirroring by asserting relative positions of known elements (status icon vs. settings gear,
bottom-bar order) and the right-alignment and reading order of the result lines.

**Acceptance Scenarios**:

1. **Given** the app language is Arabic, **When** the live screen opens, **Then** the premium status icon sits at
   the top right and the settings gear at the top left, and the bottom-bar controls appear in mirrored order.
2. **Given** the app language is Arabic and the fake camera supplies the reference face, **When** a result such
   as a label with a percentage is drawn, **Then** it is right-aligned, anchored to the bottom-right of the
   screen, and the percentage stays attached to its label in the correct reading order.
3. **Given** the app language is Hebrew, **When** the settings screen opens, **Then** titles, summaries and
   switches are mirrored.
4. **Given** any RTL language, **When** the camera preview or a still image is shown, **Then** the image itself is
   **not** mirrored by the layout direction (only the front-camera mirroring defined in 002 applies).

---

### User Story 3 - Every new screen is translated too (Priority: P1)

The rewrite adds text the native app never had: camera-permission rationale and recovery, an entertainment
disclaimer, a privacy notice, Restore Purchases, an About screen, licenses and credits, localized error
messages, and accessibility labels for results. A user in any supported locale sees these in their own
language, not English islands in a translated app.

**Why this priority**: Without this, the most trust-sensitive screens (privacy, purchases, permissions) would
be the only ones in English.

**Independent Test**: In Jest, check that every key in the catalogue has a value in every shipped locale or
carries an explicit, reasoned fallback mark. On device, force Portuguese, deny camera access on the fake
camera, and check that the permission rationale and the open-settings action are in Portuguese.

**Acceptance Scenarios**:

1. **Given** the app language is Portuguese and camera access is denied, **When** the live screen shows its
   permission message (spec 002), **Then** the message and its action are in Portuguese.
2. **Given** the app language is German, **When** the user opens the privacy notice and About screens (spec 007)
   and the Premium screen with Restore Purchases (spec 006), **Then** all their text is in German.
3. **Given** a string added in a later change has no translation yet in Swahili, **When** it is displayed in
   Swahili, **Then** the English text is shown in its place and nothing crashes or shows a raw key.

---

### User Story 4 - Errors I can understand (Priority: P2)

When something goes wrong (a share fails, the image cannot be loaded, the store is unavailable), the user sees
a short message in their own language that says what happened and what to do, instead of an English message
followed by a raw exception.

**Why this priority**: Native error toasts are English-only and expose technical text; fixing this improves
every locale but affects only failure paths.

**Independent Test**: Force Korean, inject a fake-camera frame, make the share target fail (spec 005's test
hook), and check that a Korean error message is shown with no exception text.

**Acceptance Scenarios**:

1. **Given** the app language is Korean, **When** sharing fails, **Then** a Korean message is shown and it contains
   no exception class names, stack text or English fragments.
2. **Given** any locale, **When** any user-visible error is raised anywhere in the app, **Then** its text comes from
   the catalogue.

---

### User Story 5 - Choose FaceBreak's language separately from the phone (Priority: P2)

A user can set FaceBreak to a different language from the rest of their device using the operating system's
per-app language setting (iOS Settings > FaceBreak > Language; Android 13+ Settings > Apps > FaceBreak >
Language), and the app follows it.

**Why this priority**: Expected platform behaviour and useful for multilingual users, but the device language
already covers most users.

**Independent Test**: On each platform, set the per-app language for FaceBreak to Hebrew while the device stays
in English, launch with the fake camera, and check that the app appears in Hebrew and mirrored.

**Acceptance Scenarios**:

1. **Given** the device is in English and FaceBreak's per-app language is Hebrew, **When** the app launches, **Then**
   it is in Hebrew with an RTL layout.
2. **Given** the per-app language list in system settings, **When** the user opens it, **Then** it lists exactly
   the locales the app ships (no more, no fewer).
3. **Given** the user changes FaceBreak's language while it is running, **When** they return to the app, **Then** it
   shows the new language without needing a reinstall (a restart by the OS is acceptable).

---

### User Story 6 - Gendered wording where the language has it (Priority: P3)

In languages whose adjectives change with gender (Spanish, French, Italian, Portuguese, Russian, Arabic and
others), Character, Character Flaws and the other gendered result labels use the feminine form when spec 003's
selection logic chooses it, as Spanish already does natively.

**Scope note**: which locales are gendered is decided by 003 FR-037. The maintainer decided on 2026-11-25
that it is every locale whose feminine strings differ from the masculine ones. This story delivers the
catalogue and the lookup, and the import emits that locale list mechanically. The Italian on-device check
below applies.

**Why this priority**: A quality improvement over native for up to 37 locales; the strings already exist.

**Independent Test**: In Jest, for each locale, feed the 003 selector's "feminine" outcome and check that the
feminine string is returned where the locale has a distinct feminine form and the masculine string otherwise.
On device, force Italian, inject the reference face that 003's golden tests record as feminine, select
Character, and check the Italian feminine label.

**Acceptance Scenarios**:

1. **Given** the app language is Italian and 003 selects the feminine set, **When** Character results are shown,
   **Then** the Italian feminine labels are used.
2. **Given** a locale whose feminine and masculine strings are identical (e.g., English, Swedish, Thai),
   **When** results are shown, **Then** output is identical whichever set is selected.

---

### User Story 7 - Maintainer re-imports and adds translations safely (Priority: P2)

A maintainer can re-run the import from the native resources at any time and get the same catalogue, can add
translations for new strings, and gets an automated failure if a locale is missing a key, breaks a
placeholder, lacks a plural form, or if UI code contains a hard-coded user-facing string.

**Why this priority**: Keeps all 50 locales (49 native plus Simplified Chinese) correct as specs 002–007 add strings, without manual diffing.

**Independent Test**: Run the import twice and check the output is byte-identical; seed a broken placeholder and
a missing key in a test locale and check the Jest checks fail with messages naming the locale and key.

**Acceptance Scenarios**:

1. **Given** the native resources are unchanged, **When** the import runs again, **Then** the catalogue does not
   change.
2. **Given** a translation drops or renames a placeholder that English has, **When** checks run, **Then** they fail
   naming the locale, key and placeholder.
3. **Given** UI code renders a literal user-facing sentence, **When** lint runs, **Then** it fails with the file and
   line.
4. **Given** the pseudo-locale is selected in a test build, **When** the smoke flow runs, **Then** every visible
   control shows pseudo-text and none is clipped or overlapping.

---

### Edge Cases

- Device language list has several entries (e.g., Basque, then Spanish): the first supported entry wins
  (Spanish), not English.
- Legacy and modern codes: device reports `id`/`he`/`nb`/`fil` while the native folders are `in`/`iw`/`no`/
  `b+fil`. They must match.
- Chinese variants: zh-Hans, zh-CN and zh-SG resolve to Simplified Chinese; zh-Hant, zh-TW, zh-HK and zh-MO
  resolve to Traditional Chinese. A bare zh with no script or region resolves to Simplified on iOS and to
  Traditional on Android (native parity for existing Play users).
- Language changes while the app is in the background: on return, all visible text, including the overlay
  results and the formatted percentages, is in the new language; averaged results (002) need not reset.
- A translation is much longer than English (German, Finnish) or uses tall scripts (Thai, Arabic, Hindi):
  overlay results wrap as in native (word wrap with indent) and controls do not clip.
- Bidirectional mixing in RTL: Latin-script text (e.g., "FaceBreak", ancestry country names left in Latin script
  in a translation), digits and "%" inside Arabic/Hebrew lines keep correct order.
- A native string with Android escaping (`\'`, `\"`, `\n`, `\@`, `&amp;`, XML comments such as
  `<!-- Front -->`): the catalogue holds the human text with escapes resolved and no comments.
- Native fragments that the rewrite combines into one sentence with placeholders (e.g., "Apparent age:" +
  number + "years"): the combined translation must reproduce the native word order for that locale.
- Strings retired with ads, consent and analytics (e.g., GDPR settings, "Personalized ads", "Usage data",
  consent-failure messages) must not appear in the catalogue.
- Percent formatting where the locale uses non-Latin digits by default (e.g., Arabic, Persian): digits follow
  the locale's default numbering system, consistently in results, share images and accessibility labels.
- Pseudo-locale must never be selectable or present in a release build.

## Requirements *(mandatory)*

### Functional Requirements

**Catalogue and import**

- **FR-001**: The app MUST keep all user-facing text in a single keyed string catalogue with one entry set per
  supported locale. English is the source locale.
- **FR-002**: The app MUST ship every locale the native app ships (the 49 listed in the Overview) plus default
  English, mapped to standard language tags (`in`→`id`, `iw`→`he`, `no`→`nb`, `b+fil`→`fil`, `b+pcm`→`pcm`,
  `ar-rEG`→`ar-EG`, `en-rGB`→`en-GB`, etc.), with `zh` kept as Traditional Chinese.
- **FR-003**: A repeatable, automated import MUST build the catalogue's carried-over entries from the native
  `values*/strings.xml` files. It MUST be deterministic (same input, identical output), resolve Android escapes
  and entities, drop XML comments, skip strings marked non-translatable, and record for each entry that it
  came from the native app.
- **FR-004**: The import MUST exclude the strings of retired features (ads, consent/GDPR, analytics,
  personalized ads, usage data) through a reviewed exclusion list, and MUST report any native string that is
  neither imported nor excluded, so nothing is dropped silently.
- **FR-005**: Where the rewrite replaces native concatenated fragments with a single message containing
  placeholders, the import MUST derive each locale's message from that locale's native fragments in native
  order, so the rendered output equals what native displayed, and MUST mark such entries for maintainer review.
- **FR-006**: Native keys MUST keep a traceable mapping to catalogue keys so a later re-import updates the same
  entries and never duplicates them.
- **FR-007**: Re-running the import MUST NOT overwrite entries added or edited after import (new strings,
  reviewed fixes). When the native text changed for such an entry, the import MUST keep the edited value, list
  each conflict (locale, key, old native text, new native text, current value) and exit with a non-zero
  status. Entries whose origin is still native import are updated without a report.

**Locale selection and fallback**

- **FR-008**: The app MUST choose its language from the user's per-app language if set, otherwise from the
  device's ordered preferred-language list, using the first entry that matches a supported locale by
  exact tag, then by language (dropping region/script), then English.
- **FR-009**: For any key with no value in the active locale, the app MUST show the regional parent's value if
  one exists (e.g., `ar-EG` → `ar`, `en-GB` → `en`), then the English value. It MUST never show a raw key or
  an empty string.
- **FR-010**: In release builds, every key MUST have a value in every shipped locale unless it carries an
  explicit fallback mark with a reason (for example, a brand name or a string awaiting translation after an
  urgent fix). Unmarked gaps MUST fail the checks in FR-030.
- **FR-011**: "FaceBreak" MUST remain untranslated everywhere, including inside translated sentences such as the
  share header owned by spec 005.

**Formatting**

- **FR-012**: All percentages shown to the user (live and still overlays, share images, accessibility labels)
  MUST be locale-aware whole-number percentages, as native `NumberFormat.getPercentInstance()`, following the
  active locale's symbol position, spacing and default digits. The per-locale formats MUST come from a committed
  table generated from a pinned Unicode CLDR release and be applied without the runtime's `Intl`, so every
  platform produces identical text (as 003 does for en and es).
- **FR-013**: Numbers in sentences (ages, age ranges, seconds in settings) MUST be formatted for the active locale.
- **FR-014**: Any message whose wording depends on a count MUST use the active locale's plural categories, and
  each locale MUST provide every category its language requires.
- **FR-015**: Messages MUST use named placeholders, never sentence assembly from fragments in UI code, so
  translators control word order.

**Right-to-left**

- **FR-016**: For ar, ar-EG, fa, he and ur the app MUST lay out every screen right-to-left: mirrored control
  order, start/end alignment, mirrored directional icons; non-directional icons (camera, gallery, crown,
  share) MUST NOT flip.
- **FR-017**: In RTL locales, overlay result lines (spec 002/004) MUST anchor at the bottom-right and be
  right-aligned, and share images (spec 005) MUST draw them the same way.
- **FR-018**: Mixed-direction text (labels with numbers, "%", Latin words) MUST render in the correct reading
  order in overlays, share images and screens.
- **FR-019**: Camera preview and still-image content MUST NOT be mirrored by the layout direction.

**Gendered strings**

- **FR-020**: The catalogue MUST hold both masculine and feminine sets for every gendered label (the 45 native
  pairs) in every locale.
- **FR-021**: The catalogue MUST record, per locale, whether its imported feminine strings differ from its
  masculine strings (37 of the 49 native folders do, including es), and the lookup MUST return the feminine
  string whenever 003 selects the feminine form. Which locales may select it (the gendered-locale list),
  selection logic, thresholds and the decision to run the Gender model belong to spec 003 (FR-026, FR-037);
  that list is every locale with distinct feminine forms (maintainer decision 2026-11-25). When 003 selects the feminine set in a locale
  with identical forms, output is unchanged.

**New strings and translation**

- **FR-022**: Every new user-facing string from specs 002–007 (permission rationale and recovery, entertainment
  disclaimer, privacy notice, Restore Purchases and its results, About and version, licenses and icon credits,
  localized errors, result accessibility labels, and any others those specs add) MUST be translated into every
  shipped locale before the first release.
- **FR-023**: New-string translations MUST be produced by machine translation and reviewed by the maintainer
  before merging, with a glossary that keeps "FaceBreak", "Premium" product naming and classifier names
  consistent with the imported translations, and with the tongue-in-cheek tone preserved (constitution:
  humorous models are presented as entertainment). Each entry MUST record its origin (native import, reviewed
  machine translation, human-contributed). Under the constitution's "Delegated reviews" rule, every review this
  spec assigns to the maintainer (FR-005, FR-023, FR-025 and the Simplified Chinese pass) is performed by the
  coding agent and recorded in this feature's research.md under "Delegated reviews".

**Errors**

- **FR-024**: Every user-visible error, warning and confirmation MUST come from the catalogue. Users MUST NOT see
  exception names, stack text or other developer text; technical detail may go only to the local developer
  log (no data leaves the device).

**Weak translations**

- **FR-025**: pcm, fil, ha and mt MUST ship (no locale is dropped). Their entries identical to English MUST be
  re-translated through FR-023 before the first release, except entries the maintainer confirms are correct as
  loanwords; those MUST be marked as intentionally identical.
- **FR-026**: The checks MUST report, per locale, how many entries are identical to English and not marked
  intentional, so weak locales stay visible.

**Per-app language**

- **FR-027**: On iOS the app MUST declare its supported localizations so the system lists FaceBreak in its
  per-app language setting with exactly the shipped locales.
- **FR-028**: On Android the app MUST declare a locale configuration listing exactly the shipped locales so
  Android 13+ shows the per-app language setting, and MUST honour that choice. On older Android versions the
  app follows the device language.
- **FR-029**: The declared locale lists MUST be generated from, or checked against, the catalogue's locale list
  so they cannot drift.

**Automated verification**

- **FR-030**: Jest checks MUST fail when: a key exists in English but not in a locale and is not fallback-marked;
  a locale has a key English lacks; a translation's placeholders differ from English (missing, extra or
  renamed); a plural message lacks a category its locale requires; or a value is empty.
- **FR-031**: A lint rule MUST fail on literal user-facing text in UI code (rendered text, accessibility labels,
  alerts, toasts). Test identifiers and the brand name are exempt via an explicit allow list.
- **FR-032**: A pseudo-locale MUST exist in development and test builds only. It MUST expand each string by at
  least 40% (minimum a few extra characters for very short strings), replace letters with accented
  look-alikes, and wrap each string in visible start/end markers so truncation and un-catalogued text are both
  obvious. A right-to-left pseudo variant MUST also exist for mirroring checks. The two use the tags `en-XA`
  (left-to-right) and `ar-XB` (right-to-left) on both platforms. 001's `release-guard` check
  MUST be extended to fail if a production bundle contains either pseudo-locale.
- **FR-033**: Maestro smoke flows, using the fake camera, MUST run on iOS and Android in at least Arabic (RTL)
  and Japanese (CJK), and in the pseudo-locale. Each flow MUST launch the live screen, classify the reference
  face, open the classifier picker, the Premium screen and Settings, and assert localized text, locale
  percent format and (for Arabic) mirrored element positions.
- **FR-034**: These checks MUST be part of the merge gate defined by spec 001.

**Core placement** (added in cross-spec review)

- **FR-035**: Locale matching (FR-008), fallback (FR-009), message formatting with placeholders and plurals
  (FR-014, FR-015) and percent and number formatting (FR-012, FR-013) MUST live in the platform-free core
  (constitution Principle II) with Jest tests; the UI layer only supplies the platform's preferred-language list
  and per-app language.

### Intentional differences from the native app

| Native | Rewrite | Reason |
|---|---|---|
| No RTL layout support; RTL languages get LTR layouts | Full mirroring for ar, ar-EG, fa, he, ur (FR-016–019) | Native defect; four shipped locales and a new iOS listing deserve correct layout |
| Feminine strings used only for "es" | Feminine strings used in every locale where they differ from the masculine ones (FR-021, 003 FR-037; maintainer decision 2026-11-25) | The translations already exist in 37 locales and match the output to the subject |
| Traditional Chinese served to all Chinese devices | Simplified Chinese added; zh variants resolve by script/region | The new iOS listing reaches Simplified-Chinese users; maintainer decision 2026-11-25 |
| English error toasts showing "<message>: <exception>" | Localized, plain-language errors with no exception text (FR-024) | Unlocalized, technical text is a defect in every non-English locale |
| Sentences assembled from fragments in code | Whole messages with named placeholders, derived from native fragments (FR-005, FR-015) | Lets translators fix word order; the import keeps today's output |
| No per-app language declaration | iOS and Android per-app language (FR-027–029) | Platform-standard behaviour |
| pcm/fil/ha/mt ship partially in English | Gaps re-translated by reviewed machine translation (FR-025) | Improves weak locales without dropping any |
| No placeholder/plural/completeness checks | Automated checks, lint rule, pseudo-locale (FR-030–033) | Keeps all 50 locales (49 native plus Simplified Chinese) correct as features change |
| Retired ad/consent/analytics strings | Excluded (FR-004) | Features retired by the constitution |
| Colour and size settings stored as translated text, so changing language can reset them (inventory §6) | Not this spec's to store, but the catalogue keys must let spec 007 store stable identifiers and display translated names | Removes a native quirk |

### Key Entities

- **Locale**: a supported language tag, its native source folder, its text direction, its parent locale
  (if regional), and whether it has distinct feminine forms.
- **Catalogue entry**: a key, its English source text, placeholders and plural categories, and per-locale values.
- **Translation value**: the text for one key in one locale, with an origin (native import, reviewed machine
  translation, human), a review state, and optional marks (fallback with reason, intentionally identical to
  English).
- **Import mapping**: native key → catalogue key (or excluded with reason); fragment-combination rules for
  messages built from several native strings.
- **Gendered pair**: a label key with masculine and feminine values per locale.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 100% of the native app's 459 translatable strings, minus the retired-feature exclusions, are
  present in the catalogue for all 49 locales, and every entry whose origin is still native import has text
  equal to native after escape resolution. Entries replaced by a reviewed re-translation or fix (FR-007,
  FR-025) are excluded from the equality check and reported by origin.
- **SC-002**: At first release, 0 unmarked missing translations across all shipped locales, including every
  string introduced by specs 002–007.
- **SC-003**: Running the import twice on unchanged native files produces 0 differences.
- **SC-004**: For pcm, fil, ha and mt, entries identical to English and not marked intentional drop from
  408/130/53/32 to 0 before first release.
- **SC-005**: 0 user-visible errors contain exception text or English in a non-English locale, verified by
  the failure-path checks.
- **SC-006**: The Arabic, Japanese and pseudo-locale Maestro smoke flows pass on both iOS and Android in every
  merge-gate run.
- **SC-007**: In the pseudo-locale smoke flow, 0 controls on the covered screens show clipped or
  un-catalogued (unmarked) text.
- **SC-008**: The number of locales offered in the Play listing and in system per-app language settings is not
  lower than native (49 plus English).

## Assumptions

- **Translation of new strings (decision)**: maintainer-reviewed machine translation, with a glossary built
  from the imported translations, is the default for every new string and for the weak-locale gaps. Native
  speakers can later replace entries; origin tracking shows which are machine-produced.
- **Weak locales (decision)**: ship all four; dropping one is a user-visible regression in the Play listing
  and would remove a language existing users already have.
- **Privacy notice translation**: the privacy notice (spec 007) is translated the same way; the English text is
  authoritative and the notice says so in each language.
- **No in-app language picker**: users change language through the operating system (device or per-app
  setting). On Android 12 and older that means device language only, matching native.
- **Regional English**: en-AU, en-GB and en-US are kept as imported (en-GB differs in about 64 strings, e.g.
  spelling). New strings default to the base English text for them unless a regional spelling differs;
  this counts as a regional-parent value under FR-009, not a missing translation.
- **Percent reference**: the expected format per locale is the Unicode CLDR percent pattern for that locale;
  where the new platform's output differs from native Android's for a locale, CLDR wins and the difference is
  documented in the tests. Exception: for en-US and es, 003's display goldens (recorded from the native
  formatter, 003 FR-009, FR-021) are authoritative for result lines; if CLDR and native differ there, the
  native output wins.
- **Text direction** is decided by the active app language, not the device's system direction.
- **Store listing**: localizing the Play and App Store listings, screenshots and the Play/App Store premium
  product title and description is a release task outside this spec; the Play listing's existing translations
  stay as they are.
- **Ownership**: each feature spec (002–007) owns the English wording of its strings; this spec owns how they are
  catalogued, translated and verified. Classifier label mapping and display rules stay in 003; share rendering
  stays in 005; settings storage stays in 007.
- **Chinese** (decided by the maintainer, 2026-11-25): the first release MUST add **Simplified Chinese
  (zh-Hans)** alongside the carried-over Traditional Chinese (zh-Hant).
  - The Simplified catalogue is generated from the Traditional strings with a deterministic
    Traditional-to-Simplified conversion. It is then put through the same maintainer-reviewed
    machine-translation pass used for new strings, for vocabulary that differs between the regions,
    not just the characters.
  - Each entry records where it came from.
  - It includes both gender forms (003 FR-037).
- **Dependencies**: spec 001 (merge gate, Maestro and Jest infrastructure, fake camera), spec 002 (overlay),
  spec 003 (gender selection, label keys, golden reference faces), specs 004–007 (their new strings).
