# Native FaceBreak (Android 1.54) — User-Facing Behaviour Inventory

This is reference material for writing specs 002 onward. It was taken from `C:\projects\tombarreras\facebreak`, at versionName 1.54 / versionCode 54 (minSdk 21, targetSdk 36), on 2026-11-25.

Path abbreviations:
- `K/` = `app/src/main/java/com/thomasjbarrerasconsulting/faces/kotlin/`
- `FD/` = `K/facedetector/`
- `S` = `res/values/strings.xml`

This describes what the native app **does**, not what the rewrite must do. Specs decide what carries over.

## 1. Classifiers

**Shared behaviour**
- **Input:** [1,224,224,3] uint8 RGB. Preprocessing is a nearest-neighbour resize, then a quantize step that usually makes each channel value one less than the pixel (FD/ModelInput.kt).
- **Output:** uint8 quantized, one score per label. Labels come from each model's embedded labels.txt.
- **Inference:** 2 threads, XNNPACK off.
- **Percentages:** locale-aware whole numbers (`NumberFormat.getPercentInstance()`). Most classifiers rescale the items they show to sum to 100%.
- **Label text:** model labels are mapped to localized display strings through a hard-coded table (FD/ClassifierText.kt). Unmapped labels show "Unknown".
- **Gendered strings:** only for the "es" locale. The Gender model runs as well, to choose masculine or feminine strings. Every other locale uses the masculine strings.
- **Face crop** (FD/FaceBoundingBoxExpander.kt). The drawn box is the same expanded rectangle.
  - Shoulder-width square: Gender, Age, Physical Features, Character, Character Flaws, Hair Style, Hair Color.
  - Eye band: Eye Color.
  - Tighter 1.5x face square: the rest.
- **Picker order:** Ancestry, Age, Character, Character Flaws, Emotions, Eye Color, Face Shape, Gender, Hair Color, Hair Style, Physical Features.
- **Default:** Age. The selection is not saved between launches.
- **Premium:** Ancestry and Character Flaws. Free users see them with a "* " prefix.

**Per-classifier rules**

| UI name | Model(s) | Labels | Tier | Display rule |
|---|---|---|---|---|
| Ancestry | AncestryModel9 | 17 regions (e.g. "East Africa (Somalia, Kenya, Ethiopia, Eritrea)", "Western Europe (France and Germany)") | Premium | Every region at 6.25% or more, rescaled, shown as "Label (NN%)" |
| Age | AgeModel5 | 101: "1".."100" and "Infant" (=0) | Free | If the top ages covering 33% of the probability span a range: "Apparent age: N years (min to max)". Otherwise: "Apparent age: N" |
| Character | CharacterModel4 | 16: Adorable, Angelic, Beautiful→"Classically Beautiful", Compassionate, Creative, Free Spirited, Honest, Kind, Naturally Beautiful, Passionate, Resourceful, Responsible, Rugged, Strong, Virtuous, Wise | Free | Filter at 1%, then 4%; rescaled |
| Character Flaws | CharacterFlawsModel3 | 17: Bossy, Confused, Cranky→"Cantankerous", Flirty, Grumpy, Impulsive, Irritating, Lazy, Melodramatic, Pompous, Proud, Rebellious, Spoiled, Timid→"Anxious", Uninhibited, Vain, Wild | Premium | Same as Character |
| Emotions | EmotionsModel1600 | 10: Angry, Disgusted, Happy, Sad, Scared, Serious, Silly, Stern, Surprised, Suspicious | Free | Top 2 only, rescaled |
| Eye Color | EyeColorModel3 | 5: Blue, Brown, Closed, Green, Grey Eyes | Free | See A |
| Face Shape | FaceShapeModel1000d | 7: Diamond, Heart, Oblong, Oval, Pear, Round, Square | Free | See B |
| Gender | GenderModel2 | Female, Male | Free | Both, with percentages |
| Hair Color | HairColorModel8 | 14: Bald, Black, Blond, Blue, Brown, Green, Grey, Neon Red, Orange, Pink, Purple, Red, White, Yellow | Free | See C |
| Hair Style | HairStyleModel4 | 17: Afro, Bald, Bob, Braided Pig Tails, Braids, Buzz Cut, Curly, Hair Bun, Head Covered, Long, Men's Medium, Mohawk, Mullet, Pig Tails, Pixie, Women's Medium, Women's Short | Free | See D |
| Physical Features | HeadwearModel3, EyebrowsModel, JawModel5, FeaturesFaceModel5 | Headwear 5, Eyebrows 4, Jaw 13 (Acne, Beard, Dimples, Freckles, Goatee, Mask, Moustache, Stubble, lip types…), Face 5 (Bindi, Earrings, Glasses, Sunglasses, Clear) | Free | See E |

**A. Eye Color**
- If Closed is the top label and above 50%: "No eyes detected".
- Otherwise: take colours until they reach 85% of the open-eye probability, up to 4 colours.
  - One colour: "Pure X (100%)".
  - Brown and blue: "Brown (x%)" plus "Trace of Blue (y%)".
  - Any other pair: "X-Y (a%/b%)".
  - A 3rd or 4th colour: an extra "Trace of X" line.

**B. Face Shape**
- First, weight the scores (Diamond 0.65, Square 0.9, Heart and Oval 0.95, Pear 1.15, Oblong and Round 1.0) and rescale.
- Then group them:

| Score | Group |
|---|---|
| ≥40% | "Very Strong X" |
| ≥30% | "Strong X" |
| ≥20% | "X" |
| ≥14% | "Slightly: …" |
| ≥7% | "Unlike: …" |
| below 7% | "Very Unlike: …" |

- A score within 3% of the next group up is moved into that group.
- A blank line goes before the Unlike groups.

**C. Hair Color**
- If Bald is above 50%: "No hair detected". Any error also shows this.
- Otherwise, keep colours above 10% and rescale.
- Pairs get compound names, e.g. "Strawberry Blond", "Salt and Pepper", "Midnight Blue", "Auburn Red", "Cinnamon".
- Remaining colours get "Touch of …" or "Trace of …" lines.

**D. Hair Style**
- Drop styles below 5% and rescale.
- The top two make a compound name ("Afro Bob", "Long Mullet", "Shaved or Balding").
- Then a blank line, then "Hint of:" followed by the minor styles.
- Renames:
  - Long → "Long Hair"
  - Men's and Women's Medium → "Medium-Length Hair"
  - Women's Short → "Short Hair"

**E. Physical Features**
- Keep:
  - headwear at 20% or more (not Clear)
  - Thick or Thin eyebrows at 35% or more (top one only)
  - jaw items at 8% or more (not Clear)
  - face items at 25% or more (not Clear)
- Merge and sort them, shown as "Label (NN%)", not rescaled.
- If nothing passes: "No physical features detected".
- Quirk: the four models share one averaging tracker, so their "Clear" labels are averaged together.

**Tone:** the copy is deliberately tongue-in-cheek: "astonishingly accurate analysis", "slow and unbelievably accurate", "elite patron, the best of the best of the best! Of the best!". There is **no entertainment disclaimer**; the only hedge is "Apparent age".

## 2. Live camera (the launcher screen)

**Layout**
- The (retired) ad banner at the top.
- Full-screen preview and overlay.
- A free/premium status icon at the top left and a settings gear at the top right.
- A black 60dp bottom bar with Gallery, Take Picture, the classifier spinner, a front/back toggle and Share.

**Camera**
- Camera1 at 480x360 and 30 fps, continuous autofocus.
- The front camera is the default and is mirrored. The choice is not saved between launches, and the toggle is hidden if the device has no front camera.

**Detection**
- ML Kit face detection with landmarks, contours and classification off, a minimum face size of 0.1, and the performance mode taken from settings.
- **Only the first detected face** is classified and drawn.

**Overlay**
- A rounded box (radius 10, with a drop shadow) around the expanded crop. Colour and width come from settings (default green, 5).
- Result lines are drawn at the **bottom left of the screen**, stacked upward, not next to the face.
  - Base text size is 60px times the font-size setting, falling to 50px if the lines don't fit.
  - Long lines word-wrap with an indent.

**Classifier choice**
- By spinner only.
- Choosing a locked classifier while free opens the Premium screen and keeps the current classifier.

**Throttling and averaging**
- One frame is processed at a time; frames that arrive meanwhile are dropped.
- A classifier runs at most every 100 ms; in between, the last results are redrawn.
- Scores are averaged over a sliding window of "Analysis time" (default 5 s). The window resets when the classifier changes or no face is seen.

**No face:** just the camera image, with no message.

**Permissions**
- The app asks for all permissions at launch, with no explanation screen.
- If camera access is denied:
  - The screen shows "Grant Camera permission if you would like to enable the amazing live video feature".
  - Take Picture, the camera toggle and Share are hidden. The Gallery button still works.
  - There is no way to ask again and no link to system settings.
- With no camera at all, the screen shows "No Camera Detected".

## 3. Still image

**Entry points:** Gallery (an image/* picker) or Take Picture (the system camera, with the photo also **saved to the user's gallery**), both from the live screen. The still screen's bar has Live, Gallery, Take Picture, the spinner and Share.

**Cancelling** the picker or camera with no image loaded closes the screen.

**Loading and display**
- EXIF rotation is applied, the image is cached as a JPEG, and it is shown fit-centred.

**Classification**
- Same overlay as the live screen.
- No averaging: each run is a fresh single classification.

**Zoom and pan**
- Pinch-zoom from 0.1x to 10x, and drag to pan.
- When a drag ends, the visible area is classified again, with dark grey filled in outside the image.
- The image, zoom and pan survive leaving and returning, in memory only.

**Also re-classifies** when the classifier changes and on return from Settings.

## 4. Share

**What is shared**
- One JPEG: the live camera frame, or the visible zoomed and panned still image.
- The box and result text are drawn onto it.
- A header reads "<Classifier> prediction brought to you by *FaceBreak*".
- No text or subject is attached.

**How**
- Uses a FileProvider cache file and ACTION_SEND, with the chooser titled "Send to…".
- On error, shows the toast "Failed to share image".

## 5. Premium

**Product**
- Play Billing 8, a one-time INAPP product with ID `premium`. Pending purchases are supported.
- Unlocks Ancestry and Character Flaws (and removed ads).

**Entry points:** the status icon (free / premium / pending), choosing a locked classifier, and Settings > Premium Status.

**Premium screen**
- A status line, one of: "You are using the Free version" / "…Premium version" / "Your Premium purchase is pending".
- A humorous description line.
- A product card with a crown, the Play title and description, and the price as "<price> (<currency>)", or "Unavailable".
- Buttons "Purchase Premium!" (disabled when already premium, when pending, or with no product details) and "Back".

**Toasts:** purchased (with the order ID), pending, canceled, invalid (signature check), payment declined.

**Purchase handling**
- Purchases are acknowledged.
- Signatures are checked against an RSA key from local.properties.

**Restore**
- **No restore button.** Purchases are queried automatically:
  - at launch
  - on resume while free
  - when the Premium screen opens
  - every 60 s while a purchase is pending or a query has failed

**Entitlement**
- **In memory only.** A cold start shows "free" until Play responds.
- Within a session, a refresh that comes back empty never takes premium away.

**Debug builds only:** a long-press consumes the purchase (for testing).

## 6. Settings

All settings are stored in the default SharedPreferences.

| Setting | Key | Default | Notes |
|---|---|---|---|
| Rectangle line width | `pref_key_face_box_line_width` | 5.0 | numeric |
| Rectangle color | `pref_key_face_box_line_color` | Green | 11 colours: Red, Green, Blue, Yellow, Black, White, Dark Gray, Light Gray, Cyan, Magenta, Transparent |
| Font color | `pref_key_classifier_text_color` | White | same 11 colours |
| Font size | `pref_key_classifier_text_size` | Medium | Very Large 1.5, Large 1.25, Medium 1.0, Small 0.75, Very Small 0.5 |
| Performance mode | `lpfdpm` | "Fast and accurate" | the other option is "Slow and even more accurate" |
| Analysis time | `pref_key_live_preview_prediction_averaging_seconds` | 5 | seconds |
| Premium Status | — | — | link to the Premium screen |
| GDPR / Usage data / Personalized ads | — | — | **retired** |
| In-App review | `pref_key_in_app_reviews` | on | |
| Open Source Licenses | — | — | Google's OSS licenses screen |

- **Quirk:** colour and size settings are stored as translated text, so changing the device language can reset them.
- **In-app review:** uses the Play Review API.
  - Triggered after 6 classifier changes in a row with no other taps in between.
  - Never in the first hour after install, and at most once an hour.
  - First eligible 5 minutes after the app starts; gated by the setting.

**Not present:** an About screen, a privacy policy link or text, a feedback link, a version display.

## 7. Localization

- 467 default strings, 459 of them translatable. The app name "FaceBreak" is not translatable.
- **49 locale folders**, each containing all 459 strings: ar, ar-rEG, b+fil, b+pcm, bg, bn, bs, ca, cs, de, el, en-rAU, en-rGB, en-rUS, es, et, fa, fi, fr, ha, hi, hr, hu, in, it, iw, ja, jv, ko, lt, lv, mt, nl, no, pl, pt, ro, ru, sk, so, sq, sr, sv, sw, th, tr, uk, ur, vi, zh.
- **Strings still identical to English** (likely untranslated):
  - pcm: 408
  - fil: 130
  - ha: 53
  - mt: 32
  - Most others: 0–26, mostly loanwords
- **Not localized:**
  - hard-coded English error toasts
  - "FaceBreak" in the share header
  - Play product text
- RTL locales: ar, fa, iw, ur.

## 8. Other

- **Onboarding:** none. The app opens straight into the live camera.
- **Errors:** shown as long toasts reading "<message>: <exception>".
- **Accessibility:**
  - Buttons have content descriptions.
  - Overlay results are drawn on a canvas, so **screen readers can't read them**.
- **Orientation:** not locked; the landscape layout is the same as portrait.
- **Theme:** always dark, with black bars. Primary colour #4CAF50, accent #7C4DFF.
- **Icons:** adaptive launcher icon, plus crown art. Icon credits (Flaticon: inipagistudio "face id", Freepik "crown") are not shown in the app.
- **Retired:**
  - the AdMob banner (top of the live and still screens; hidden for premium)
  - the UMP consent form
  - Firebase Analytics events (classifier selection, image source, share)
  - the AD_ID permission
