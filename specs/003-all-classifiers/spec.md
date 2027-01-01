# Feature Specification: All Classifiers, Display Rules & Golden Parity

**Feature Branch**: `003-all-classifiers`

**Created**: 2026-11-25

**Status**: Draft

**Input**: User description: "All 11 user-facing classifiers (Physical Features combines 4 models; 14
model files in total): picker order, default and free/premium marking; per-classifier face crop;
every native display rule stated precisely enough for table-driven unit tests in the pure core;
golden-output parity with the native app, model level and display text; Spanish gendered-string
selection via the Gender model; the entertainment framing the constitution requires; and how the
classifier selection persists."

## Overview

FaceBreak's value is the eleven things it "tells you" about a face. Each classifier turns raw model
scores into a few short result lines, using rules that grew up in the native Android app: filters,
rescaling, compound names such as "Strawberry Blond" or "Afro Bob", groupings such as "Very Strong
Oval", and a handful of renames. Users of the Play listing know these outputs. The rewrite replaces
that listing as an update (constitution, Release & Migration), so it must say the same things for
the same face.

This feature defines:
- the classifier catalogue: names, picker order, default, premium marking, crops and models
- every display rule, as pure functions from a score vector to result lines (Appendix A)
- golden parity: model-level scores (from 001) plus display-text parity against the native
  formatter
- masculine/feminine wording selection via the Gender model, in Spanish and the other gendered
  locales (FR-037)
- the entertainment framing and disclaimer
- persistence of the chosen classifier

Out of scope, by spec number:
- **002**: the live camera screen, face detection, throttling, score averaging over time, and
  where the result lines and box are drawn.
- **004**: still-image analysis.
- **005**: sharing a result image.
- **006**: buying and restoring premium, and the Premium screen.
- **007**: settings, privacy notice, licenses, in-app review.
- **008**: translated wording for every string, including the Spanish masculine/feminine pairs, and
  locale-specific number formatting beyond en-US and es.

Native reference: Android FaceBreak 1.54 (`specs/native-app-inventory.md` §1, and the source files
it cites under `FD/`: `FaceClassifierProcessor.kt`, `ClassifierText.kt`, the per-classifier
`*ClassifierProcessor.kt` files, `GenderClassifier.kt`, `FaceBoundingBoxExpander.kt`,
`BitmapCropper.kt`).

### Intended tone *(constitution: humorous models are entertainment)*

FaceBreak is a party trick that takes itself mock-seriously. The native copy promises "astonishingly
accurate analysis"; the joke is the gap between that confidence and what a face can really reveal.
- **Age, Gender, Eye Color, Hair Color, Hair Style, Face Shape, Physical Features**: deadpan
  "expert" descriptions, with flourishes like "Salt and Pepper", "Very Strong Oval" or "Trace of
  Blue". Playful, never mocking.
- **Character**: flattering. Every label is a compliment ("Kind", "Wise", "Naturally Beautiful").
- **Character Flaws** (premium): a gentle roast ("Pompous", "Melodramatic", "Cantankerous"). Teasing
  among friends, never cruel; no label refers to appearance, health or identity.
- **Emotions**: a light read of the expression of the moment.
- **Ancestry** (premium): a playful guess at regional origin. It is the most sensitive classifier;
  its framing must make clear it is a guess from appearance, not a statement of anyone's heritage
  (see FR-030 and Risks).

## Clarifications

### Session 2026-12-18

- Q: FR-026 and User Story 6 say the feminine form is chosen only when the app is in Spanish, but FR-037 makes every locale whose feminine strings differ a gendered locale; which one decides when GenderModel2 runs for wording? → A: FR-037. The feminine form can be chosen, and GenderModel2 runs for wording, in every gendered locale (Spanish is one of them); in all other locales the masculine form is used and the model does not run for wording. FR-026 and User Story 6 are reworded to match (answered from FR-037, the maintainer's decision of 2026-11-25, and 008 FR-021).
- Q: When the Gender classifier itself is shown in a gendered locale, is GenderModel2 run a second time to choose the wording form, or is that frame's own output reused? → A: The frame's own unaveraged GenderModel2 output on that crop is reused; the model is not run twice. Native runs it again on the identical input, which gives the same scores, so the result is the same. The form can therefore disagree with the averaged Gender lines on a borderline face, as in native (answered from native `GenderClassifier.kt` and `FaceClassifierProcessor.kt`).
- Q: 002 FR-028 says locked picker entries are "announced as locked", while FR-003 here gives the spoken label "Ancestry, premium"; what does a screen reader say for a locked premium entry? → A: The name followed by "premium" (for example "Ancestry, premium"); that spoken premium label is the locked announcement 002 FR-028 asks for, and no separate "locked" word is added. Entitled users hear only the name (answered from FR-003 and D2 of this spec, which 002 FR-028 defers to for the marker).
- Q: What happens if the saved classifier cannot be read at launch, or saving it fails? → A: An unreadable saved value is treated like no saved value, so Age is selected (FR-034). A failed save is silent: the chosen classifier stays selected for the current session and no error is shown (answered from FR-034 and the native app, which never saved the selection and showed no errors for it).

## User Scenarios & Testing *(mandatory)*

All end-to-end flows use the fake camera from 001 (Principle III), set to a fixture face photo
chosen so the top result has a clear margin. Result lines are read from the screen as text: 002 and
004 expose them to accessibility and test tooling rather than only painting them.

### User Story 1 - Every classifier gives its native-style answer (Priority: P1)

A user opens FaceBreak, sees an Age result straight away, then opens the classifier picker, chooses
any of the free classifiers, and sees that classifier's result lines for the face in view, worded
and formatted as the native app words them: "Apparent age: 34 years (29 to 38)", "Pure Brown
(100%)", "Strawberry Blond (62% Blond / 38% Red)", "Very Strong Oval (41%)", "Glasses (88%)".

**Why this priority**: the classifiers are the product. Without them, nothing else in specs 002–008
has anything to show.

**Independent Test**: launch the test build with the fake camera on a fixture face. For each of the
nine free classifiers in turn, select it and confirm that a result appears whose lines match that
classifier's line pattern (Appendix A) and include the fixture's expected top label. The same
fixture's frames, run through the core with the classifier's crop and models, give the same lines
as the screen shows.

**Maestro primary scenario**: launch with the fake camera on a pipeline fixture → assert the Age
result matches `Apparent age: \d+( years \(\d+ to \d+\))?` → open the picker → choose "Hair Style" →
assert a result line is visible and the Age line is gone → repeat for each free classifier.

**Acceptance Scenarios**:

1. **Given** a fresh install, **When** the app opens on a face, **Then** the selected classifier is
   Age and the result has the Age format.
2. **Given** any free classifier is chosen, **When** a face is in view, **Then** the result lines
   are produced by that classifier's rules in Appendix A, from that classifier's crop (FR-006) and
   model(s) (FR-004).
3. **Given** Physical Features is chosen, **When** a face is in view, **Then** the four feature
   models all run on the same crop and their surviving items appear as one list sorted by score,
   or "No physical features detected" if none survive.
4. **Given** the classifier changes, **When** the next result appears, **Then** it contains only
   the new classifier's lines; nothing from the previous classifier is left on screen.

---

### User Story 2 - Display text provably matches the native app (Priority: P1)

The maintainer, and the coding agent that implements this feature, need objective proof that the
rewrite says exactly what the native app says. For every model, the 001 model-level goldens keep
passing. On top of those, a set of score vectors with the native app's rendered result lines,
recorded from the native formatter itself, is replayed through the rewrite's display rules, and
the lines must match character for character.

**Why this priority**: an agent cannot judge whether "Medium-Length, Curly Hair" or "Curly
Medium-Length Hair" is right. Only the native app can. Without this gate, the many small rules in
Appendix A will drift.

**Independent Test**: run the display-text golden suite in the core test runner (no device). Then
change one threshold (for example Ancestry's 6.25% cut-off to 6%) and confirm that the suite fails
and names the classifier, the score vector and the differing line. Separately, inject the
pipeline-level fixture photos through the fake camera and confirm each classifier's top label
matches the native reference (001 pipeline level).

**Maestro primary scenario**: launch with the fake camera on a pipeline fixture, choose each
classifier, and assert the first result line contains the native reference's top label for that
fixture (for example the fixture recorded as "Vain" shows a line starting "Vain (").

**Acceptance Scenarios**:

1. **Given** the native-recorded display goldens (FR-021), **When** the display suite runs, **Then**
   every recorded score vector produces exactly the native lines (same lines, same order, same
   characters, including blank lines), except for the listed intentional differences (FR-024).
2. **Given** the 001 model-level goldens, **When** the golden check runs, **Then** all 14 models
   pass within 001's tolerance. This feature adds no new tolerance.
3. **Given** a change to any display rule, label table or percent formatting, **When** the verify
   command runs, **Then** any change in rendered text fails the gate unless the golden is
   deliberately regenerated and the change is called out (Principle IV).

---

### User Story 3 - Premium classifiers are visible but marked (Priority: P2)

A free user scrolling the picker sees all eleven classifiers, with Ancestry and Character Flaws
clearly marked as premium. Choosing one does not switch to it; it hands off to the premium flow
(006) and keeps the current classifier. A premium user sees no markers and can choose any
classifier.

**Why this priority**: premium is the app's only revenue, and the marking is how users discover it.
The unlock itself is 006.

**Independent Test**: with the test build's entitlement set to free and the fake camera on a
fixture, open the picker and confirm the order, the two markers, and that choosing Ancestry leaves
the current classifier selected and reports a premium hand-off. With the entitlement set to
premium, confirm no markers and that Ancestry produces Ancestry lines.

**Maestro primary scenario**: free entitlement → open picker → assert eleven entries in the order
of FR-002 → assert "Ancestry" and "Character Flaws" carry the premium marker → tap "Ancestry" →
assert the Premium screen (006) appears → go back → assert the Age result is still shown.

**Acceptance Scenarios**:

1. **Given** a free user, **When** the picker opens, **Then** Ancestry and Character Flaws show the
   premium marker (FR-003) and the other nine do not.
2. **Given** a free user, **When** they choose Ancestry or Character Flaws, **Then** the selection
   does not change, no premium model runs, and the premium flow (006) opens.
3. **Given** a premium user, **When** the picker opens, **Then** no entry is marked, and choosing
   either premium classifier shows its results.
4. **Given** a pending purchase (006), **When** the picker opens, **Then** the premium classifiers
   are still marked and locked.

---

### User Story 4 - It is obviously just for fun (Priority: P2)

Whatever classifier is shown, the user can see that FaceBreak is entertainment. A short, jokey line
sits under the results on every result screen. Ancestry adds a second line saying that it is a
guess from a face, not a DNA test.

**Why this priority**: the constitution requires humorous models to be presented as entertainment,
and app-store review of face analysis, especially Ancestry, is far smoother with a visible framing.

**Independent Test**: with the fake camera on a fixture, cycle through every classifier (premium
entitlement on) and confirm the entertainment line is visible and readable by a screen reader each
time, and the Ancestry line appears only for Ancestry.

**Maestro primary scenario**: launch with premium entitlement → assert the entertainment line text
is visible under the Age result → choose Ancestry → assert the Ancestry line is also visible →
choose Gender → assert the Ancestry line is gone and the entertainment line remains.

**Acceptance Scenarios**:

1. **Given** any classifier result is on screen, **When** the user looks at the results, **Then**
   the entertainment line (FR-029) is visible directly beneath them.
2. **Given** Ancestry is selected, **When** results show, **Then** the Ancestry line (FR-030) is
   also shown.
3. **Given** no face is in view, **When** no result lines are shown, **Then** neither line is shown
   either (nothing to frame).

---

### User Story 5 - The app remembers my classifier (Priority: P3)

A user who always uses Hair Color closes the app, opens it the next day, and is back on Hair Color
without reaching for the picker.

**Why this priority**: a convenience, but one that every returning user feels. Native always resets
to Age.

**Independent Test**: with the fake camera on a fixture, choose Emotions, stop the app, relaunch,
and confirm Emotions is selected and its lines are shown. Clear the app's data, relaunch, and
confirm Age.

**Maestro primary scenario**: launch with `clearState` → choose "Emotions" → stop the app → launch
again without clearing state → assert the picker shows Emotions and an Emotions-style line
(`.+ \(\d+%\)`, two lines) is visible.

**Acceptance Scenarios**:

1. **Given** the user chose a free classifier, **When** the app is relaunched, **Then** that
   classifier is selected.
2. **Given** the saved classifier is premium and the user is not entitled at launch, **When** the
   app opens, **Then** Age is shown, and the premium flow does not open by itself.
3. **Given** the same case, **When** 006 confirms premium during that launch and the user has not
   chosen another classifier yet, **Then** the saved premium classifier is selected.
4. **Given** a fresh install or cleared data, **When** the app opens, **Then** Age is selected.

---

### User Story 6 - Spanish wording agrees with the face (Priority: P3)

A user with the app in Spanish sees "Honesta" for a face the Gender model reads as female and
"Honesto" for one it reads as male. The same applies in every other gendered locale (FR-037).
Users in all other locales see the single (masculine/neutral) form, and the Gender model is not
run for this purpose.

**Why this priority**: it is a parity detail for one language, but getting it wrong is visible and
awkward for Spanish speakers. The wording itself is 008; this spec defines when each form is used.

**Independent Test**: in the core, render Character lines for a fixed score vector with gender
choice "masculine" and with "feminine" and confirm the selected string keys differ only in form.
On a device, set the app language to Spanish, inject a fixture the Gender model reads as female,
choose Character, and confirm the feminine strings appear; repeat with a male fixture.

**Maestro primary scenario**: launch in Spanish with the fake camera on a fixture recorded as
"Female" → choose Gender → assert the line starting "Femenina (" → relaunch on a fixture recorded as
"Male" → assert the line starting "Masculino (".

**Acceptance Scenarios**:

1. **Given** the app language is Spanish (any region) or another gendered locale (FR-037), **When**
   a gendered classifier shows results, **Then** the feminine form is used if and only if the
   Gender model's top label on that frame's crop is "Female" (FR-026).
2. **Given** a locale that is not gendered, **When** any classifier shows results, **Then** the
   masculine form is used and the Gender model is not run for wording.
3. **Given** a non-gendered classifier (for example Hair Color), **When** results show in Spanish,
   **Then** the Gender model is not run for wording.

---

### Edge Cases

- **No face in view**: no classifier runs and no result lines are shown (native shows only the
  camera image; 002 owns the screen).
- **Rules that would produce no lines**, for example an Ancestry vector with no region at 6.25% or
  more, or a Hair Style vector with nothing at 5% or more: the result is a single "Unknown" line
  (FR-023). Native shows nothing.
- **Degenerate score vectors** (all zero, or a zero sum where a rule divides): never shown as "NaN"
  or "∞". They follow FR-023: the classifier's own "nothing detected" line if it has one, otherwise
  "Unknown".
- **Ties between scores**: the label that comes first in the model's label order sorts first, as in
  native (stable descending sort over label order). This matters for Physical Features, Emotions and
  Eye Color.
- **Exact threshold values**: each rule's comparison (`>`, `≥`, `<`) is stated in Appendix A and is
  tested at the boundary value in both directions.
- **Crop outside the image or empty**: the whole frame is classified instead (native
  `BitmapCropper` fallback, already in 001's core).
- **Eye band crop is not square**: it is resized to the model input without keeping the aspect
  ratio, as in native.
- **Unknown model label** (a label missing from the display table): shown as "Unknown", as in
  native.
- **Saved classifier no longer exists** (a future version removes one): Age is selected.
- **Entitlement lost** (refund or revocation): during the session, 006 FR-010 switches the display to
  Age at once with a brief message. The saved selection is not overwritten (FR-039), so at the next
  launch FR-035 applies: Age is shown, and the saved classifier returns if 006 confirms premium.

## Requirements *(mandatory)*

### Functional Requirements

**Catalogue, picker and default**

- **FR-001**: The app MUST offer exactly eleven classifiers: Ancestry, Age, Character, Character
  Flaws, Emotions, Eye Color, Face Shape, Gender, Hair Color, Hair Style, Physical Features.
- **FR-002**: The picker MUST list them in that order (native order). Names are localized (008).
- **FR-003**: Ancestry and Character Flaws are premium (constitution). For a user who is not
  entitled (free or pending, as defined by 006), each MUST carry a visible premium marker that is
  also announced by screen readers as the name followed by "premium" (for example "Ancestry,
  premium"). This spoken label is the locked announcement required by 002 FR-028; no separate
  "locked" word is added. Entitled users MUST see no marker and hear only the name.
- **FR-004**: Each classifier MUST use exactly these models:

  | Classifier | Model(s) | Tier |
  |---|---|---|
  | Ancestry | AncestryModel9 | Premium |
  | Age | AgeModel5 | Free |
  | Character | CharacterModel4 | Free |
  | Character Flaws | CharacterFlawsModel3 | Premium |
  | Emotions | EmotionsModel1600 | Free |
  | Eye Color | EyeColorModel3 | Free |
  | Face Shape | FaceShapeModel1000d | Free |
  | Gender | GenderModel2 | Free |
  | Hair Color | HairColorModel8 | Free |
  | Hair Style | HairStyleModel4 | Free |
  | Physical Features | HeadwearModel3, EyebrowsModel, JawModel5, FeaturesFaceModel5 | Free |

  GenderModel2 additionally runs for Spanish wording selection (FR-026).
- **FR-005**: Choosing a premium classifier while not entitled MUST leave the current selection
  unchanged, MUST NOT run the premium model, and MUST open the premium flow (006).

**Crops**

- **FR-006**: Each classifier MUST crop the detected face with the native crop mode (as implemented
  in 001's core from `FaceBoundingBoxExpander`), and all of a classifier's models MUST run on that
  one crop:
  - **shoulders** (shoulder-width square): Age, Gender, Character, Character Flaws, Hair Style, Hair
    Color, Physical Features (all four models)
  - **eyes** (eye band): Eye Color
  - **face** (1.5× face square): Ancestry, Emotions, Face Shape
- **FR-007**: The rectangle drawn around the face (002/004) MUST be the same rectangle the
  classifier crops.

**Display rules (pure core)**

- **FR-008**: Each classifier's display rule MUST be a pure core function from its score vector(s)
  (one score per label, in model label order), the gender form (FR-026), and the display strings,
  to an ordered list of result lines. A blank line is an empty string. Rules MUST be exactly those
  in Appendix A.
- **FR-009**: Percentages MUST be whole numbers formatted as the native app formats them: the
  locale's percent pattern (en-US "12%"; es exactly as the native formatter renders it, which the
  display goldens record), rounding ties to even,
  applied to values computed with the same single-precision arithmetic as native, so that
  boundary cases such as 12.5% render identically.
- **FR-010**: Before applying a rule, scores MUST be sorted descending, ties kept in model label
  order. (For live camera, the averaged scores from 002 are the input; 002 owns averaging,
  including the native Emotions behaviour of taking the top two labels before averaging.)
- **FR-011**: Labels MUST be shown through the display table of Appendix A.10, including the
  renames (Beautiful → "Classically Beautiful", Cranky → "Cantankerous", Timid → "Anxious",
  hair style Bald → "Bald" via the internal name "Hairless", Long → "Long Hair", Men's Medium and
  Women's Medium → "Medium-Length Hair", Women's Short → "Short Hair", eye labels without "Eyes").
  A label not in the table MUST show as "Unknown".
- **FR-012** (Ancestry): rule A.1.
- **FR-013** (Age): rule A.2.
- **FR-014** (Character, Character Flaws): rule A.3.
- **FR-015** (Emotions, Gender): rule A.4.
- **FR-016** (Eye Color): rule A.5.
- **FR-017** (Face Shape): rule A.6.
- **FR-018** (Hair Color): rule A.7.
- **FR-019** (Hair Style): rule A.8.
- **FR-020** (Physical Features): rule A.9.

**Golden parity**

- **FR-021**: The project MUST hold **display-text goldens** recorded from the native app's own
  formatter code (extending 001's documented regeneration procedure). Each entry is: classifier,
  locale, gender form, the exact score vector(s) stored losslessly (no 6-decimal rounding), and the
  native result lines. The set MUST include:
  - the score vector of every 001 model-level reference, rendered by its classifier (Physical
    Features entries combine the four feature models' vectors for the same fixture where
    available, otherwise synthetic)
  - a synthetic branch-coverage set covering every rule branch, threshold boundary and table entry
    in Appendix A, including every Hair Color and Hair Style compound name
  - locales en-US and es; for es, both gender forms for every gendered classifier.
  The goldens MUST be committed as text that can be reviewed line by line, like 001's references.
- **FR-022**: The display-text golden suite MUST run in the core test runner without a device and
  MUST be part of the verify gate. A mismatch MUST name the classifier, locale, gender form, input
  vector and the first differing line.
- **FR-023**: When a rule would produce no lines, or a sum it divides by is zero, the result MUST be
  the classifier's "nothing detected" line if it has one (Eye Color "No eyes detected", Hair Color
  "No hair detected", Physical Features "No physical features detected"), otherwise a single
  "Unknown" line. No line may contain "NaN" or "∞".
- **FR-024**: The display-text comparison MUST apply only the intentional differences listed in
  this spec (the Face Shape "Slightly" spacing and FR-023). Each MUST be a named, tested exception;
  no other deviation from native text is allowed.
- **FR-025**: 001's model-level goldens (strict) and pipeline-level goldens (top label) MUST keep
  passing for all 14 models. Pipeline-level runs MUST use each classifier's crop from FR-006.

**Spanish gendered wording**

- **FR-026**: When the app's display language is a gendered locale (FR-037; Spanish, any region,
  is one), and the classifier's lines include a gendered label (Character, Character Flaws,
  Emotions, Gender), the gender form MUST be chosen by running GenderModel2 once, unaveraged, on
  the same crop and frame as the classifier: feminine if its top label is "Female", masculine
  otherwise. A Female/Male tie resolves to "Female" (label order), as in native. For the Gender
  classifier, that frame's own unaveraged GenderModel2 output MUST be reused for the form rather
  than running the model again (same input, same result as native's second run); the form may
  therefore disagree with the averaged Gender lines on a borderline face, as in native. In every
  locale that is not gendered, and for non-gendered classifiers, the masculine form MUST be used
  and GenderModel2 MUST NOT run for this purpose.
- **FR-027**: The gender-form choice MUST be a plain input to the display rules (FR-008), so it
  can be fixed in unit tests and display goldens.
- **FR-028**: The masculine/feminine string pairs themselves are defined by 008. Where a language
  has one form, both keys hold the same text.

**Entertainment framing**

- **FR-029**: Whenever result lines are shown on the live (002) or still-image (004) screen, an
  entertainment line MUST be shown directly beneath them, visually secondary to the results, not
  dismissible, and readable by screen readers. English text: **"Just for fun! FaceBreak is
  astonishingly confident and not remotely scientific."** It is localized by 008.
- **FR-030**: When Ancestry is shown, a second line MUST follow the entertainment line. English
  text: **"A guess from a face, not a DNA test."**
- **FR-031**: The entertainment line MUST NOT be shown when there are no result lines.
- **FR-032**: This spec owns the text of both lines; other specs place it and MUST NOT write their
  own variants. Placements:
  - live (002) and still (004) result screens: FR-029, plus FR-030 for Ancestry;
  - shared images (005 FR-014): the FR-029 line, plus the FR-030 line when the shared result is
    Ancestry;
  - About (007 FR-060): both lines, always;
  - Premium screen (006 FR-021): the FR-029 line as its entertainment note.

**Selection persistence**

- **FR-033**: The chosen classifier MUST be saved on the device whenever the user changes it, and
  restored at launch. It MUST NOT leave the device (constitution, Privacy).
- **FR-034**: With no saved value, an unrecognized one, or one that cannot be read, the app MUST
  select Age. If saving the selection fails, the chosen classifier MUST stay selected for the
  current session and no error is shown.
- **FR-035**: If the saved classifier is premium and the user is not entitled at launch, Age MUST
  be shown without opening the premium flow. If 006 confirms entitlement later in the same launch
  and the user has not chosen another classifier meanwhile, the saved classifier MUST then be
  selected. A user's later choice always wins.
- **FR-036**: Changing the classifier MUST discard the previous classifier's result lines at once
  and restart averaging (002).

**Added in cross-spec review**

- **FR-037**: This spec owns the list of locales in which GenderModel2 runs and the feminine form
  can be chosen (the "gendered locales"); 008 only supplies the strings. **Decided by the maintainer
  (2026-11-25): the gendered locales are every locale whose imported feminine strings differ from
  the masculine ones** (37 of the 49 native folders, plus Simplified Chinese if its strings differ;
  008 FR-021 produces the list mechanically from the catalogue). This is an intentional difference
  from native, which used the feminine strings for es only. Because native never displayed the
  feminine strings outside es, FR-021's native-recorded display goldens MUST cover es in both
  gender forms, and for each other gendered locale the feminine output MUST be checked by
  core-generated goldens. These are the native formatter's line structure with the locale's
  feminine strings substituted, reviewed once by the maintainer.
- **FR-038**: 001 recorded no pipeline-level references for GenderModel2 or HairStyleModel4 (no
  matching uncropped originals). The display-golden recording (FR-021) MUST also record both
  models' outputs on existing 001 pipeline fixtures, so the Gender, Hair Style and Spanish-wording
  end-to-end flows (User Stories 1 and 6) have recorded expected labels.
- **FR-039**: A selection made for the user by 006 FR-028 (premium bought after choosing a locked
  classifier) counts as the user's choice and MUST be saved (FR-033). The automatic fall-back to Age
  on lost entitlement (006 FR-010) is not a user choice and MUST NOT overwrite the saved selection.
- **FR-040**: Screen-reader announcements of result lines follow 002 FR-042. The entertainment and
  Ancestry lines are readable on focus but are not part of result announcements.

### Intentional differences from the native app

| # | Native | Rewrite | Reason |
|---|---|---|---|
| D1 | Classifier resets to Age at every launch | Last choice is saved locally and restored (FR-033–FR-035) | Returning users usually want the same classifier. Saving a local preference collects nothing, so the privacy rules are unaffected. Age is still the first-run default, so the first impression is unchanged. |
| D2 | Free users see a "* " prefix on premium names | A premium marker (crown, matching the app's crown art) with a spoken "premium" label (FR-003) | "*" says nothing to new users and screen readers read it as "star". The behaviour of choosing a locked entry is unchanged. |
| D3 | No entertainment disclaimer; only "Apparent age" hedges | A jokey entertainment line under every result, plus an Ancestry line (FR-029–FR-030) | Required by the constitution and helps app-store review. The wording keeps the native mock-confident voice. |
| D4 | The four Physical Features models share one averaging history keyed by label, so the three "Clear" labels (Headwear, Jaw, Face) are averaged together | Averaging is kept per model and label | **Fixed, because it has no visible effect.** "Clear" is the only label shared between the models, and it is always filtered out of the display, so every shown line is identical either way. Golden tests are single-frame and unaffected. Keeping the quirk would put an invisible oddity in the averaging code (002) for no benefit. |
| D5 | Face Shape's "Slightly" line has no space before the bracket: "Slightly: Oval, Heart(16%/15%)" | "Slightly: Oval, Heart (16%/15%)" | A visible typo; the "Unlike" lines already have the space. It is the only text change allowed in display goldens apart from D6 (FR-024). |
| D6 | A rule with no survivors shows nothing (for example a flat Ancestry vector), and zero sums can render "NaN" | "Unknown", or the classifier's "nothing detected" line (FR-023) | An empty result under a face box looks broken. The native output in these cases is a bug, not designed behaviour. |

### Key Entities

- **Classifier**: one of the eleven user-facing choices. Attributes are its identifier, display name
  key, picker position, tier (free or premium), crop mode, models, display rule and whether it uses
  gendered labels.
- **Score vector**: one score per label for one model, in label order, from one frame (or averaged
  over frames by 002).
- **Gender form**: masculine or feminine. An input to display rules.
- **Result lines**: the ordered text lines a display rule produces, blank lines included.
- **Display golden**: classifier, locale, gender form, lossless score vector(s) and the native
  result lines.
- **Saved selection**: the last classifier the user chose, stored only on the device.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 100% of the native-recorded display goldens render identically in the rewrite (with
  only the D5/D6 exceptions), in en-US and in es with both gender forms.
- **SC-002**: Every branch, boundary and table entry in Appendix A is exercised by at least one
  table-driven unit test, including every entry of tables A.7.1, A.7.2 (50 colour pairs) and A.8.1
  (78 style pairs).
- **SC-003**: All 14 models keep passing 001's model-level and pipeline-level goldens on both
  platforms.
- **SC-004**: On both platforms, each of the eleven classifiers can be selected and shows its result
  for an injected face within 2 seconds of being chosen.
- **SC-005**: The entertainment line is present on 100% of result screens checked by the end-to-end
  flows, and the Ancestry line on 100% of Ancestry results and on no others.
- **SC-006**: A user's chosen classifier is restored on 100% of relaunches in the end-to-end flows;
  a fresh install starts on Age every time.
- **SC-007**: A free user cannot reach a premium classifier's results through the picker in any
  end-to-end flow.

## Assumptions

- **Native is the reference** for every rule, including its oddities (for example "1 years", the
  Infant label shown as age "0", Hair Color's single Brown shown as "Pure Brown" through the Eye
  Color string), except for D1–D6. Plural and grammar fixes, if any, belong to 008.
- **Gender selection uses the active classifier's crop and a single frame**, exactly as native,
  even though GenderModel2 was trained on shoulder crops and the Emotions crop is tighter. In live
  view the Spanish form can therefore flip between frames on borderline faces; this is accepted for
  parity and can be revisited after 002 measures it.
- **Native-recorded display goldens are in en-US and es only** (other gendered locales use the core-generated goldens of FR-037). Other locales' digits and percent patterns
  are 008's to verify; the rules here are language-independent apart from FR-009 formatting.
- **Synthetic score vectors** need not be outputs a model could produce. They exist to hit rule
  branches; the native formatter accepts any scores.
- **Entitlement state** (free, pending, premium) and when it becomes known at launch come from 006.
  This spec only says how the picker and the saved selection react to it.
- **The disclaimer wording** above is the default English copy. The maintainer may adjust the
  wording without changing this spec's requirements, as long as it says "just for fun" or
  equivalent and keeps the Ancestry "not a DNA test" meaning.
- **End-to-end fixtures** are pipeline-level fixtures from 001 whose recorded top label leads the
  runner-up by a margin wider than 001's tolerance, so device runtime differences cannot change
  what the flow asserts.
- **The test build can set the entitlement and the app language** for end-to-end flows; how is
  decided in the plans for 006 and 008.

## Risks for the Maintainer

- **Ancestry may draw app-store scrutiny.** It infers regional origin from a face. Apple's review
  guidelines and Google Play policy both look closely at apps that infer sensitive traits such as
  ethnicity or race from images, and the iOS listing is new (constitution, Release & Migration), so
  it gets a full first review. **Decided by the maintainer (2026-11-25): Ancestry ships on both
  platforms as-is, as part of the fun.** The release task is to prepare an App Review note. The note
  should cite the FR-030 Ancestry line, entertainment framing, on-device processing and that no data
  is collected. (Updated 2026-12-31: the note is in `docs/store-listing.md`. It does not say that no
  data is collected, because ML Kit sends diagnostics, 007 research A-45.)
- **Gender and Character Flaws** are lower-risk but sit near the same policies (binary gender
  inference; unflattering labels). The entertainment line covers them; no extra action is proposed.

## Appendix A: Display Rules Reference

Conventions for every rule:
- `s(label)` is the label's score. Lists are sorted descending, ties in label order (FR-010).
- "Rescale over K" means each kept score is divided by the sum of the kept scores.
- `p%` is a percentage formatted per FR-009. `Name` is the label's display text (A.10), with the
  gender form applied where the label is gendered.
- Line patterns use `Name (p%)` unless stated.

### A.1 Ancestry (not gendered)

1. Keep regions with `s ≥ 0.0625`.
2. Rescale over the kept regions.
3. One line per kept region, `Name (p%)`, in order.

### A.2 Age (not gendered)

Ages: label "1".."100" are that number; "Infant" is 0.
1. `N` = age of the top label.
2. Walk the sorted list, adding each score to a running total and widening `[min, max]` to include
   each age visited. Stop after the first entry where the running total `> 0.33`.
3. If `min == max`: `Apparent age: N`. Otherwise: `Apparent age: N years (min to max)`.

### A.3 Character and Character Flaws (gendered)

1. Keep labels with `s ≥ 0.04`. (Native first filters at 0.01, then at 0.04; the result is the same.)
2. Rescale over the kept labels; one line per kept label, `Name (p%)`.

### A.4 Emotions and Gender (gendered)

- **Emotions**: take the top two labels, rescale over those two, two lines `Name (p%)`.
- **Gender**: both labels, rescaled over both, two lines `Name (p%)`.

### A.5 Eye Color (not gendered)

1. If the top label is "Closed Eyes" and its `s > 0.5`: one line, `No eyes detected`.
2. Otherwise, let `open` be the sorted list without "Closed Eyes" and `T` the sum of its scores.
   Take colours from `open` in order until the taken scores sum to `≥ 0.85 × T`, or 4 colours are
   taken. Rescale over the taken colours.
3. One colour `X`: `Pure X (100%)` ("Pure Blue", "Pure Brown", "Pure Green", "Pure Grey").
4. Two or more, first two `X`, `Y`:
   - if `{X, Y}` is `{Brown, Blue}` in either order: `X (a%)`, then `Trace of Y (b%)`
   - otherwise: `X-Y (a%/b%)`
5. A third colour adds `Trace of Z (c%)`; a fourth adds `Trace of W (d%)`.

### A.6 Face Shape (not gendered)

1. **Weight** each score: Diamond 0.65, Square 0.9, Heart 0.95, Oval 0.95, Oblong 1.0, Round 1.0,
   Pear 1.15. Rescale over all seven weighted scores, then sort.
2. **Group** by weighted score: Very Strong `≥ 0.40`; Strong `[0.30, 0.40)`; Regular
   `[0.20, 0.30)`; Slight `[0.14, 0.20)`; Unlike `[0.07, 0.14)`; Very Unlike `< 0.07`.
3. **Promote**: go through Strong, Regular, Slight, Unlike, Very Unlike in that order, and each
   group's members in descending order. A member moves up one group if that group, as it stands
   after earlier moves, is not empty and its lowest member's score minus this member's score is
   `< 0.03`. Very Strong members never move. A member moves at most one group.
4. **Render**, in order:
   - each Very Strong `X`: `Very Strong X (p%)`
   - each Strong `X`: `Strong X (p%)`
   - each Regular `X`: `X (p%)`
   - if none of the above produced a line: each Slight `X` as `X (p%)`; otherwise, if Slight is not
     empty: `Slightly: X, Y (p%/q%)` (names joined by ", ", percentages by "/"; see D5)
   - if Unlike or Very Unlike is not empty: a blank line
   - if Unlike is not empty: `Unlike: X, Y (p%/q%)`
   - if Very Unlike is not empty: `Very Unlike: X, Y (p%/q%)`

### A.7 Hair Color (not gendered)

1. If the top label is "Bald" and its `s > 0.5`: one line, `No hair detected`.
2. `L` = labels other than Bald with `s > 0.10`, in order, rescaled over `L`. If `L` is empty:
   `No hair detected`.
3. Tests on a list `L` (scores rescaled, `L[0]` highest):
   - `oneDominant(L)`: `|L| = 1` or `L[0] > 1.5 × L[1]`
   - `twoDominant(L)`: `|L| = 2` or `L[0] > 1.5 × L[2]`
   - `threeDominant(L)`: `|L| = 3` or `L[0] > 1.5 × L[3]`
   - `secondProminent(L)`: `|L| > 1` and `oneDominant(L[1..])` and `L[0] < 2 × L[1]`
4. Pieces:
   - `pct(X, Y)` = `a% X / b% Y`
   - **Solo(X)**: Black → `Pure Black (100%)`; Blond → `True Blond (100%)`; Brown → `Pure Brown
     (100%)`; Red → `True Red (100%)`; any other → `X (100%)`
   - **Primary(X, Y)**, Y prominent: the name from table A.7.1 for the ordered pair → `Name
     (pct(X, Y))`; if none → `X with a hint of Y (pct(X, Y))`
   - **Pair(X, Y)**, two dominant: the first matching row of table A.7.2 for the unordered pair →
     `Name (pct(X, Y))`; if none → `X and Y (pct(X, Y))`
5. Top level, first matching case:
   - `|L| = 1`: `Solo(L[0])`
   - `oneDominant(L)`: if not `secondProminent(L)`: `L0 (a%)` + Rest(`L[1..]`, "Touch of "); else
     `Primary(L0, L1)` + Rest(`L[2..]`, "Touch of ")
   - `twoDominant(L)`: `Pair(L0, L1)` + Rest(`L[2..]`, "Touch of ")
   - `threeDominant(L)`: `L0 (a%)`, `L1 (b%)`, `L2 (c%)` + Rest(`L[3..]`, "Touch of ")
   - otherwise: every colour as `X (p%)`
6. Rest(R, prefix), with the same scores (not rescaled again), first matching case:
   - `|R| = 0`: nothing
   - `|R| = 1`: `prefix X (p%)`
   - `oneDominant(R)`: if not `secondProminent(R)`: `prefix R0 (p%)` + Rest(`R[1..]`, "Trace of ");
     else `prefix Primary(R0, R1)` + Rest(`R[2..]`, "Trace of ")
   - `twoDominant(R)`: `prefix Pair(R0, R1)` + Rest(`R[2..]`, "Trace of ")
   - `threeDominant(R)`: three lines, each `prefix X (p%)`, + Rest(`R[3..]`, "Trace of ")
   - otherwise: every colour as `prefix X (p%)`

   The prefixes are exactly "Touch of " and "Trace of " (with one trailing space).

**A.7.1 Primary colour with a prominent secondary** (ordered: primary → secondary: name)

| Primary | Secondary → name |
|---|---|
| Black | Blue → Blue-Black; Purple → Violet Black; Brown → Deep Brown-Black |
| Blond | White → Light Blond; Brown → Medium Blond; Red → Strawberry Blond; Yellow → Light Yellow Blond; Orange → Light Golden Blond |
| Yellow | White → Light Yellow; Brown → Honey Yellow; Blond → Yellow Blond |
| Brown | Black → Dark Brown; Red → Red Brown; Blond → Light Brown; Purple → Plum Brown; Yellow → Dark Honey Brown; Orange → Dark Golden Brown |
| Red | Blond → Natural Red; Black → Dark Red; Brown → Auburn Red; Pink → Raspberry Red; Purple → Crimson Red; Orange → Red-Orange; Neon Red → Brilliant Red |
| Neon Red | Orange → Flaming Red; Red → Brilliant Red |
| Orange | Neon Red → Brilliant Red-Orange; Red → Brilliant Strawberry Blond; Blond → Bright Golden Blond; Brown → Golden Brown |
| Grey | White → Light Grey |

**A.7.2 Two dominant colours** (unordered; check the groups top to bottom; within the first group
whose colour is in the pair, check its partners left to right; if none match, use the "and" form
and do not check later groups)

| If the pair contains | Partner → name |
|---|---|
| Black | Blue → Midnight Blue; Purple → Dark Purple; White or Grey → Salt and Pepper; Brown → Deep Brown; Red → Deep Red; Orange → Deep Orange; Neon Red → Dark Neon Red |
| Blond | White → Platinum Blond; Brown → Dark Blond; Red → Light Red; Yellow → Bright Blond; Orange → Golden Blond |
| Brown | Red → Cinnamon |
| Red | Pink → Dark Pink; Purple → Maroon Red; Neon Red → Bright Red; Orange → Bright Red-Orange |
| Grey | White → Grayish White |

### A.8 Hair Style (not gendered)

1. Keep styles with `s ≥ 0.05`, in order. The model label "Bald" is treated as "Hairless"
   (displayed "Bald").
2. Rescale over the kept styles.
3. `m` = the number of kept styles whose score **before** rescaling is `≥ 0.10`, but at least 1.
   `main` = the first `m` styles; `hints` = the rest.
4. Describe(list):
   - empty: nothing; one style: `Name (p%)`
   - two or more: Compound(`L0`, `L1`), then each further style as `Name (p%)`
   - Compound(X, Y): if table A.8.1 has the ordered pair: `Compound (a% X / b% Y)` (names via A.10);
     otherwise two lines `X (a%)` and `Y (b%)`
5. Output Describe(`main`); then, if `hints` is not empty: a blank line, `Hint of:`, and
   Describe(`hints`). (Compound names apply within the hints too.)

**A.8.1 Hair style compounds** (ordered: first → second: name)

| First | Second → name |
|---|---|
| Afro | Hairless → Thin Afro; Bob → Afro Bob; Buzz Cut → Short Afro; Curly → Loosely-Curled Afro; Men's Medium → Medium-Length Afro; Mohawk → Afro Mohawk; Long → Long Afro; Pixie → Afro Pixie |
| Hairless | Afro → Thin Afro; Buzz Cut → Shaved or Balding; Curly → Thin, Curly Hair; Men's Medium → Thin, Medium-Length Hair; Long → Long, Thin Hair; Women's Medium → Thin, Medium-Length Hair; Women's Short → Short, Thin Hair |
| Bob | Afro → Afro Bob; Curly → Bob with Curl; Long → Long Bob; Men's Medium → Tousled Bob; Pixie → Pixie Bob; Women's Medium → Medium Bob; Women's Short → Short Bob |
| Braids | Curly → Thick Braids |
| Buzz Cut | Afro → Short Afro; Hairless → Very Short Hair; Men's Medium → Short Hair |
| Curly | Afro → Tightly-Curled; Hairless → Thin, Curly Hair; Bob → Curly Bob; Braids → Thick Braids; Long → Long, Curly Hair; Men's Medium → Medium-Length, Curly Hair; Mohawk → Curly Mohawk; Mullet → Curly Mullet; Pig Tails → Loosely-Curled Hair; Pixie → Curly Pixie; Women's Medium → Medium-Length, Curly Hair; Women's Short → Short, Curly Hair |
| Long | Hairless → Long, Thin Hair; Bob → Long Bob; Curly → Long Hair with Curl; Mullet → Long Mullet; Women's Medium → Medium-Long Hair; Men's Medium → Medium-Long Hair |
| Men's Medium | Afro → Medium-Length Afro; Hairless → Thin, Medium-Length Hair; Bob → Medium Bob; Buzz Cut → Short Hair; Curly → Medium-Length, Curly Hair; Long → Medium-Long Hair; Mullet → Medium-Length Mullet; Pixie → Tousled Pixie; Women's Short → Short Hair |
| Mohawk | Afro → Afro Mohawk; Curly → Curly Mohawk; Pixie → Pixie Mohawk |
| Mullet | Curly → Curly Mullet; Long → Long Mullet; Men's Medium → Medium-Length Mullet; Pixie → Pixie Mullet; Women's Medium → Medium-Length Mullet; Women's Short → Short Mullet |
| Pixie | Afro → Afro Pixie; Bob → Bob Pixie; Curly → Curly Pixie; Men's Medium → Tousled Pixie; Mohawk → Pixie Mohawk; Mullet → Pixie Mullet |
| Women's Medium | Hairless → Thin, Medium-Length Hair; Bob → Medium Bob; Curly → Medium-Length, Curly Hair; Long → Medium-Long Hair; Mullet → Medium-Length Mullet |
| Women's Short | Hairless → Thin, Short Hair; Bob → Short Bob; Curly → Short, Curly Hair; Men's Medium → Short Hair; Mullet → Short Mullet |

Styles with no compound entries as first style: Braided Pig Tails, Hair Bun, Head Covered, Pig
Tails.

### A.9 Physical Features (not gendered; four models, one crop)

1. Keep, from each model's sorted scores:
   - **Headwear**: labels other than "Clear" with `s ≥ 0.20`
   - **Eyebrows**: only "Thick Eyebrows" or "Thin Eyebrows" with `s ≥ 0.35`, at most one (the
     higher)
   - **Jaw**: labels other than "Clear" with `s ≥ 0.08`
   - **Face**: labels other than "Clear" with `s ≥ 0.25`
2. Concatenate in that model order, then sort descending (ties keep that order).
3. One line per item, `Name (p%)` with the **unrescaled** score.
4. If nothing is kept: `No physical features detected`.

### A.10 Display names (English; translations are 008)

| Model label(s) | Shown as |
|---|---|
| Ancestry regions | the label text as is (for example "Western Europe (France and Germany)") |
| "1".."100", "Infant" | used only as numbers by A.2 |
| Character: Beautiful | Classically Beautiful (gendered) |
| Character: all other labels | the label (gendered) |
| Character Flaws: Cranky / Timid | Cantankerous / Anxious (gendered) |
| Character Flaws: all other labels | the label (gendered) |
| Emotions: all labels | the label (gendered) |
| Gender: Female / Male | Female / Male (gendered) |
| Eye Color: Blue / Brown / Green / Grey Eyes | Blue / Brown / Green / Grey; "Pure …" and "Trace of …" forms per A.5 |
| Eye Color: Closed Eyes | No eyes detected |
| Face Shape: all labels | the label; "Strong …" and "Very Strong …" forms per A.6 |
| Hair Color: all colours | the label |
| Hair Style: Hairless (model "Bald") | Bald |
| Hair Style: Long | Long Hair |
| Hair Style: Men's Medium, Women's Medium | Medium-Length Hair |
| Hair Style: Women's Short | Short Hair |
| Hair Style: all other labels | the label |
| Physical Features: all kept labels | the label (for example "Thick Eyebrows", "Sunglasses") |
| anything else | Unknown |

Fixed phrases: "Apparent age:", "years", "to", "No eyes detected", "Pure", "Slightly",
"Unlike", "Very Unlike", "No hair detected", "with a hint of", "and", "Touch of ", "Trace of ",
"Hint of:", "No physical features detected", "Unknown".
