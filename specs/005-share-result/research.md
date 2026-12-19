# Research: Share Result

Phase 0 of the plan. Decisions are numbered §1 to §14; assumptions recorded during clarify keep
their names; plan-stage assumptions are A-6 onwards. Nothing in the Technical Context of
[plan.md](plan.md) is left as NEEDS CLARIFICATION.

Sources read: spec.md; specs/native-app-inventory.md §2–§4, §7; native `ShareUtils.kt`,
`LivePreviewActivity.startShareIntent` / `saveCurrentImageToCache` / `getBitmapOfDisplayedImage` /
`onPause`, `ImageUtils.saveImageToCache`, `strings.xml` (en, es); the 002, 003 and 004 plans,
research and contracts; the current code (`packages/core/src/live`, `still`, `i18n`;
`src/ui/live`, `src/ui/still`; `src/adapters/still`; `modules/still-image`; launch arguments;
release guard; verify checks); `expo-sharing` 58.0.24 (package sources, Android manifest, iOS module);
`react-native-vision-camera` 5.2.5 `PreviewView.takeSnapshot`.

## Assumptions

Recorded during the unattended clarify stage (2026-12-18). Each is also in spec.md under
Clarifications.

- **Header placement**: top start corner, wrapped to the image width, "FaceBreak" italic at the end
  of the last line. Source: native `ShareUtils.drawClassifierAndLogo` (starts at x = 0.5 x text
  size, one line every 1.5 x text size from the top).
- **Output size and quality**: the pixel size of the shared on-screen area (native copies the
  preview view's bitmap at its width and height) and JPEG quality 100 (native
  `ImageUtils.saveImageToCache` default). This replaces the earlier assumption that left the size to
  the plan.
- **Header and disclaimer styling**: white text on a 50%-opacity black band. Native draws the header
  with the user's text paint; the spec already departs from that (FR-015, "Intentional
  differences"), and the band is the simplest style that stays legible on any photo and with a
  Transparent text colour. Header size follows the user's font size as native; the disclaimer is
  75% of that so the long 003 FR-029 line usually fits on one line.
- **Disclaimer overflow**: shrink to fit down to the minimum result-text size, then wrap, so FR-016
  (in bounds, no overlap) holds on narrow images. Result lines stack upward above it.
- **In-app review streak**: Share resets it, as native `startShareIntent` calls
  `Review.resetLaunchInAppReviewCount()`, and 007 FR-071 already lists Share among resetting
  interactions.

Plan-stage assumptions (2026-12-18, unattended plan stage):

- **A-6 Live photo = the frame the displayed result came from** (§2). The live overlay's box and
  lines belong to the last classified frame; the snapshot pairs exactly that frame with exactly that
  box and those lines. The camera preview may already show a newer frame (a few tens of ms), but the
  box drawn on screen was computed from the classified frame, so this is the only pairing in which
  box, text and pixels agree. It is also the only one that is deterministic under the fake camera
  (SC-002).
- **A-7 Live share resolution** (§2). The classified frame's longest side is 480 px (002 A-12, native
  analysed 480x360) from a 640x480 preview-sized camera buffer; it is scaled with filtering to the
  preview area's device-pixel size with cover fit. The photo is therefore softer than native's
  preview bitmap; the overlay text and box are drawn at full output resolution and stay sharp. A
  sharper frame would mean a second, larger conversion per camera frame on the frame thread, which 002
  A-48 showed is the live screen's bottleneck. Revisit after the reference-device check if the photo
  looks too soft.
- **A-8 Output size cap 4096 px**. FR-017's "on-screen area in device pixels" is honoured exactly on
  every phone and tablet in use (all below 4096 px per side). If a side would exceed 4096 px the
  image is scaled down uniformly to fit, to bound memory (64 MB per bitmap). Never hit in practice.
- **A-9 Still photo is re-rendered from the working copy at output size** (§3), with the same
  viewport plan maths as 004 (`renderPlan`) but a 4096-px cap instead of the 2048-px classification
  cap, so the shared image has the screen's device-pixel size even on phones whose viewport is taller
  than 2048 px. The box is scaled from the classified frame to the output (same aspect ratio).
- **A-10 When Share is enabled** (FR-003). Live: the screen is in `live` mode, the displayed state has
  a box and at least one result line, and no analysis error. Still: `stillView` shows a box (no
  gesture, no stale box) and at least one line, and the screen is not loading. Everywhere else it is
  disabled. The still screen briefly disables Share during a pinch or pan because the box is hidden
  then (004 FR-015): what would be shared is not what is on screen.
- **A-11 While a share is in progress the control stays visually enabled** but reports
  `accessibilityState.busy = true` and ignores taps (FR-021). Greying it out for the half second of
  composition would flicker; on iOS the sheet covers the screen anyway.
- **A-12 Failure message is an in-app banner, not a system toast** (FR-023). React Native has a toast
  only on Android; the same banner (`share-failed`) on both platforms is shown for 4 s (Android
  `Toast.LENGTH_LONG` is 3.5 s), announced once to screen readers, and does not block the screen.
- **A-13 The share sheet pause keeps the averaging window** (FR-009, US2 AC3). On Android the chooser
  pauses the activity and React Native reports `background`; the live screen stops the camera as it
  does for any pause (native `onPause` stops the preview too, and the camera must not run while the
  app is hidden). The pause is marked as caused by the share, and the restart that follows does not
  reset the pipeline. Samples older than the window age out by timestamp as usual. iOS presents the
  sheet over the app without backgrounding it, so the camera keeps running.
- **A-14 "Dismissed" and "completed" are indistinguishable in production**. `expo-sharing` resolves
  once when the sheet closes, whatever the user did (Android `OnActivityResult`, iOS
  `completionWithItemsHandler` resolves unconditionally). Neither shows a message (FR-022). Only the
  recording fake reports `completed` and `cancelled` separately, for tests.
- **A-15 App-own English strings only** (`bar.share`, `share.header`, `share.chooserTitle`,
  `share.failed`). As in 002–004, app-own keys have English text and fall back to English in other
  locales until 008 translates them. The header is a template with `{classifier}` and `{logo}`
  placeholders so translators can reorder it (native concatenated fragments, which 008 calls out as a
  defect; native Spanish "Presentado por Prediction" is a mistranslation and is not imported).
- **A-16 RTL reference image from test-only strings** (revised at analyze, 2026-12-18). The rewrite
  has only `en` and `es` today (003), so no RTL locale can be launched yet. The spec's Verification
  section and SC-003 nevertheless require a rendered RTL reference image on both platforms, and a
  reference case is a fixed snapshot, not a launched locale. So 005 adds an `rtl` reference case
  whose snapshot has `direction: 'rtl'` and fixed test-only Arabic strings for the header template
  (with `{classifier}` and `{logo}`), classifier name and result lines. These strings are test data
  only, never shown to users and not product translations (008 owns those). The core layout is also
  unit-tested for `rtl` (positions, alignment, italic run order). When 008 adds RTL locales it may
  switch the case to real translations and re-record the reference (called out per Principle IV).
- **A-17 Review streak hook**. 007 owns the review streak (FR-070 to FR-075) and is not built yet.
  005 adds an `InteractionSink` port with `nonClassifierInteraction()` to the shared app services,
  called on every Share tap whatever the outcome; until 007 it is a no-op whose calls are counted in
  test builds.
- **A-18 Reference images are committed** (§12). They are composed only from synthetic photos
  (`fixtures/synthetic/*`, already committed) with fixed boxes and text, contain no faces, and are a
  few hundred KB each. They live in `golden/references/share/<platform>/` like 002's per-platform
  goldens, and are recorded from the CI device run's results, not by hand.
- **A-19 Text measurement by words**. The core wraps text from word widths measured natively at a
  reference size (§6); widths scale linearly with font size. Inter-word kerning is ignored and a 2%
  safety margin is kept. A single word wider than the line is broken by character widths, also
  measured natively.
- **A-20 Shadow on result lines and box, none on banded text**. The result lines and box are drawn
  exactly as on screen (002 A-9, A-10: black shadow offset (-2, 2) dp radius 3 dp; box shadow (-5, 5)
  px at 60% black). Header and disclaimer sit on their band and have no shadow.
- **A-21 Margins**. Result and disclaimer blocks use the on-screen inset of 12 dp (scaled to pixels);
  the header uses native's x = 0.5 x size and 1.5 x size line pitch. Bands span the full image width
  and their text block with 0.25 x size padding above and below.
- **A-22 Ancestry line placement**. The disclaimer block is 003's framing lines in `framingLines`
  order (entertainment, then Ancestry when applicable), each starting on its own line.
- **A-23 Last-resort fit**. If header, result lines and disclaimer still do not fit after the
  on-screen shrink rules (only possible on very small or very wide images), every text size is
  scaled down by the same factor until they fit, never below 8 px. A Jest test proves FR-016 for
  each classifier's longest result on a 320x320 dp image at ratio 1, and on the smallest landscape
  viewport.
- **A-24 Test-only share script**. The recording fake is driven by a launch argument
  `shareScript` (steps `complete`, `cancel`, `fail`, `compose-fail`), like 004's `stillLibrary`. An
  exhausted script answers `complete`. Test builds without the argument use the real share sheet so
  manual testing still works; every Maestro flow sets it, so automation never opens the real sheet
  (spec Verification).

Recorded during the unattended implement stage (2026-12-18, iteration 1):

- **A-25 Disclaimer size**. The disclaimer is drawn at `DISCLAIMER_SCALE` = 0.75 x the result
  text size (FR-015: smaller than the results but still legible), so the last-resort fit (A-23)
  shrinks it in step with the results.
- **A-26 Composition crosses the bridge as JSON**. `modules/share-image` receives the core
  composition as one JSON string (photo, box, text runs with absolute positions, bands) rather than
  as many typed arguments, so Kotlin and Swift draw from the same tested data structure (FR-018).
  Each `TextRun` carries `group`, the index of the source text it came from (result line or
  framing line; 0 for the header), so tests can check that a wrapped line stays with its source.
- **A-27 Interaction counter in production**. The `InteractionCounter` that counts share taps
  (and that the test diagnostics read) runs in production builds too. It holds a number in memory,
  sends nothing and stores nothing, and it keeps one code path for tests and release.
- **A-28 The live share frame is the detection frame**. The live share composes the frame whose
  detection produced the boxes and lines on screen (`LiveViewState.frame`), never a newer preview
  frame, so the box and the lines always match the photo (spec US2). The test-only
  `share-frame-match` diagnostic compares the composed frame's sequence with the one shown at the
  tap.
- **A-29 A separate event for resuming after the share sheet**. The live screen state gains
  `share-started`, `share-ended` and `share-pause-resumed`. Going to the background while the sheet
  is open sets `pausedForShare`; on return `resumeKeepsWindow` keeps the result window (lines stay)
  and skips the pipeline reset that an ordinary background-and-return does (native `onPause` keeps
  the last result while the chooser is shown). The initial-state test in `screen-state.test.ts` was
  extended with the two new fields; no assertion was removed.
- **A-30 share-live fixture pair**. `share-live.yaml` alternates `age/pipeline-03` and
  `age/pipeline-02`. Only one Age fixture passes the e2e margin rule, so the pair is chosen by
  `shareLiveFixtures` as the first two face fixtures whose top labels differ on every platform set
  (default, x86_64, ios), without the margin rule. The flow only needs the two frames to give
  different lines, which the frame-match check then pairs with the shared photo.
- **A-31 Reference JPEGs go through the share cache**. The golden-share device run writes each
  composed JPEG to `cache/share/reference-<case>.jpg` (the module accepts only destinations inside
  the share cache), reads it back as base64, and deletes it, so the reference path exercises the
  same file rules as a real share.
- **A-32 The recorder records without a script**. In test builds without `shareScript`, the real
  share sheet is used, but the recording wrapper still counts and records outcomes, so manual
  testing shows the same diagnostics as automation.
- **A-33 Screens without share services**. A screen rendered without a share environment (unit
  tests of other features) gets an inert `NO_SHARE` environment; Share is then not built and never
  shown.
- **A-34 Share is a built feature**. `src/config/built-features.ts` now lists `share`. The 004 test
  that asserted Share was hidden (004 deferred it to this feature) was replaced by tests that Share is
  built and that every build variant agrees; this is the spec change, not a weakened check.
- **A-35 E2E time budget unchanged**. The last green CI run on main took 12 of 30 minutes in the
  `android` job and 15 of 45 in `ios`. The four share flows (each well under a minute) and the
  `golden-share-*` steps fit inside the existing budgets, so no budget or job split is changed.
- **A-36 live-age.yaml asserts SC-001 on `first-result-ms`** (CI finding, run 50460370008; the same
  failure made main red in runs 50389947497 and 50452034849). On the 16 KB emulator the step-2 wait
  (`live-result` "Apparent age", timeout 5000) failed after 2.6 s with the result on screen;
  Maestro shortens a visibility wait by the time since its last interaction (here the launch), so
  the wait measured app start-up, not SC-001. SC-001 is "within 5 seconds of the first frame
  containing a face", which is exactly `first-result-ms` (002 data model: first face frame to first
  lines; 1955 ms in that run). The flow now waits up to 30 s for the result and then asserts
  `first-result-ms` < 5000, as `still-gallery.yaml` does for 004's SC-001. The bound itself is
  unchanged; the 002 contract (`contracts/test-launch.md` § live-age.yaml step 2) is updated to match.
- **A-37 A flow that only lost the device gets one deferred attempt** (CI finding, run 50467453389;
  the same flow failed in run 50442937549). Both attempts of the first flow, `classifier-persistence`,
  failed within 250 ms of starting with Maestro's `device offline` / `DeviceServerDiedException`,
  while `adb` worked before and after and every later flow passed; the retry's recovery wait (010
  A-38) did not help because the connection was dropping again within seconds. The e2e check now
  gives a flow whose every attempt failed that way (read from Maestro's output or `commands.json`;
  never a timeout or a failed step) one more attempt, `attempt-3`, after the other flows and after
  the same recovery wait. If it passes, the flow is reported **flaky**, as any retry pass is; if it
  fails, the flow fails. No step, wait or bound changes, so the check is not weakened.
- **A-38 iOS strips the Exif and Photoshop segments ImageIO adds** (CI finding, run 50471688996:
  golden-share-ios failed all six cases on FR-017). With no metadata dictionary, `CGImageDestination`
  still writes a 76-byte APP1 Exif segment (pixel dimensions, colour space) and a 56-byte APP13
  Photoshop segment; nothing from the source photo or device. `modules/share-image` now encodes to
  memory and drops every APP1 and APP13 segment before writing the file; the pixels are unchanged.
  The check (any APP1 Exif or XMP fails) is unchanged.
- **A-39 iOS right-aligns a run by its ink** (CI finding, run 50471688996: on iOS the rtl case drew
  "FaceBreak" 3 px from "من"; the left-to-right "by FaceBreak" gap is 12 px and Android's is 16–17 px
  both ways). An italic run's ink leans past its advance width on the right. In an RTL header the
  logo's right edge faces the Arabic text, so the overhang ate most of the space. In
  `modules/share-image` (iOS), a right-aligned run now ends at its x by its image bounds
  (`CTLineGetImageBounds`) when they extend past the advance; upright runs are unchanged. Two
  earlier attempts changed the core's measuring instead (runs 50477479469 and 50482157615 drew the
  identical image) and were reverted. Run 50494006838 widened the gap from 3 px to 5 px; the rest is the
  Arabic final letter's tail reaching left past its advance, left for 008 to tune with real
  right-to-left locales. On iOS the long-result case wraps a lone ")" onto its own
  line because the system font is wider than Android's; that is the 002 wrap rule working and
  nothing is cut off.
- **A-40 The android job runs as two shards** (CI finding, run 50487940823: the job was cancelled at
  its 30-minute limit 22 minutes into e2e-android). 005's four share flows took the lane to 24 flows
  and about 18 minutes of flow time (run 50482157615), plus about 8 minutes of setup and 5 of
  goldens, so a run with a few retries no longer fits 001 SC-003 ("every CI job finishes in under 30
  minutes"). The job is now a matrix of two shards, each on its own emulator: both run every golden
  check, and `FACEBREAK_E2E_SHARD=k/2` makes e2e-android run every other flow from the k-th, so every
  flow still runs exactly once per CI run. The gate reads the combined result, so a failure in either
  shard fails the android job. Shard 1 still uploads `verify-android`; shard 2 uploads
  `verify-android-2`. The 16 KB lane is not sharded.

## §1 Share hand-off library

- **Decision**: `expo-sharing` **58.0.24** (current stable for SDK 58), `shareAsync(fileUri, {
  mimeType: 'image/jpeg', UTI: 'public.jpeg', dialogTitle: messages('share.chooserTitle') })`. No
  config plugin is added (the plugin only configures the experimental "share into the app"
  extension, which FaceBreak does not offer).
- **Rationale**: it is the Expo SDK's share module. On Android it shares through its own
  `FileProvider` (`${applicationId}.SharingFileProvider`, cache path included) with `ACTION_SEND`,
  `EXTRA_STREAM`, `FLAG_GRANT_READ_URI_PERMISSION` and `Intent.createChooser(…, dialogTitle)`, which
  is exactly native's intent minus the explicit type lookup; it attaches no text or subject (FR-020).
  On iOS it presents `UIActivityViewController` with the file URL only. It adds no permission;
  its manifest adds a `<queries>` entry for `ACTION_SEND`, which is not a permission (004's
  `permissions` check stays green).
- **Alternatives considered**: React Native's `Share` (Android shares only text or a URL string, no
  file); `react-native-share` (third-party, larger surface, attaches text unless configured, extra
  native code); a hand-written intent in a local module (duplicates `expo-sharing`'s FileProvider
  and chooser handling on two platforms).
- **Not used**: `getSharedPayloads`, `getResolvedSharedPayloadsAsync` (may use the network),
  `useIncomingShare`, `clearSharedPayloads`. A repo test forbids them (§11).

## §2 Which pixels the live share uses

- **Decision**: the RGBA `Frame` whose result is displayed (A-6), kept by `LivePipeline` as a
  reference in `LiveViewState.frame` (no copy; frames are immutable), scaled to the preview area's
  device-pixel size with cover fit and mirrored for the front lens exactly as the preview shows it
  (`frameRectToView` maths; frames are always unmirrored, 002 FR-008). Text is never mirrored.
- **Rationale**: FR-005/FR-006 demand frame, box and lines from one instant; SC-002 demands 100% in
  automation. The pipeline already publishes box and lines with their frame size; adding the frame
  reference makes the pairing exact. Memory: one 480x360 RGBA frame (≈ 0.7 MB) retained.
- **Alternatives considered**: VisionCamera `PreviewView.takeSnapshot()` (Android only, taken after
  the tap, unpaired with the result, and unavailable for the fake preview); keeping a ring of
  full-resolution frames (memory and frame-thread cost, 002 A-48); freezing the preview on tap
  (changes the live screen, and the spec keeps the preview running).

## §3 Which pixels the still share uses

- **Decision**: the working copy (004 `cache/still/<token>.jpg`), cropped and scaled natively by the
  share module with a `renderPlan(image, view, viewport, pixelRatio, 4096)` plan (A-9), on a
  `#444444` fill, at the visible viewport's device-pixel size. The box comes from the displayed
  `StillOutcome` (classified frame coordinates) scaled to the output.
- **Rationale**: identical geometry to what the classifier saw and what the screen shows (FR-007),
  at the screen's resolution, without sending megabytes of RGBA through JavaScript. The share module
  decodes only the source rectangle (Android `BitmapRegionDecoder` with `inSampleSize`; iOS
  `CGImageSource` + `cropping(to:)`), so memory stays bounded.
- **Alternatives considered**: the classified frame (≤ 2048 px: smaller than the screen on tall
  phones); `still-image`'s `renderViewport` at 4096 px returned to JS and passed back (two ~10 MB
  copies through Hermes); sharing a handle across modules (couples two native modules).

## §4 Composition is a core data structure (FR-018)

- **Decision**: `composeShare(snapshot, metrics) → ShareComposition` in
  `packages/core/src/share/compose.ts`, pure: output size, photo layer, box (rect, radius, colour,
  width, shadow), and text runs (text, x, baseline y, size, colour, weight, italic, alignment,
  shadow) plus bands (rect, colour). Native code only draws it in order (FR-010).
- **Rationale**: Principle II; every layout rule (header, wrap, shrink, non-overlap, RTL, mirroring)
  becomes a Jest test without rendering.
- **Alternatives considered**: drawing with native text layout (`StaticLayout` / CoreText frames):
  the wrap and shrink rules would live in two native codebases and be untestable in Node.

## §5 Rendering and encoding: a new local Expo module `modules/share-image`

- **Decision**: a third local module, same layout as `face-detector` and `still-image`, with two
  functions: `measureText` (sync, batch) and `composeShareImage(composition, photoBytes?, destPath)`
  (async). Android: `Bitmap` ARGB_8888 + `Canvas`, `Paint` with `Typeface.DEFAULT` /
  `DEFAULT_BOLD` / italic, `setShadowLayer`, `RectF` round rect, `Bitmap.compress(JPEG, 100)` to a
  temporary name then rename. iOS: `CGContext` (sRGB, no alpha) + Core Text (`CTLine`,
  system font, italic trait, `NSShadow`-equivalent `setShadow`), `CGImageDestination`
  `public.jpeg`, quality 1.0, no properties dictionary. Frame bytes arrive as `ByteArray` /
  `Data` (002 A-43, A-45).
- **Rationale**: no image library is in the dependency set that draws text with platform fonts on
  both platforms (`react-native-nitro-image` and `expo-image-manipulator` do not draw text); Skia
  would add ~6 MB and a new native library. Framework APIs only; no `.so` (16 KB check unaffected).
  Neither encoder writes EXIF, GPS or maker notes (FR-017); the device step checks it (§12).
- **Alternatives considered**: `@shopify/react-native-skia` (size, new native lib, still needs
  JPEG export plumbing); `react-native-view-shot` of an off-screen view (rasterizes at screen scale
  only, layout in React, hard to guarantee pixel size and metadata; captures by view, not by data).

## §6 Text measurement for wrapping

- **Decision**: the core lists the distinct words (and, for over-long words, characters) of every
  text block with their style (`regular`, `semibold`, `italic`); the adapter measures them in one
  synchronous `measureText` call at a reference size of 100 px; `composeShare` scales widths
  linearly and wraps greedily (A-19). Space width is measured too.
- **Rationale**: keeps wrapping in the core with one native call per share (≈ 50–200 strings).
- **Alternatives considered**: a fixed per-character width table (wrong for proportional fonts and
  non-Latin scripts); an async measurer called per candidate line (hundreds of bridge calls).

## §7 Layout rules (FR-012 to FR-016)

Units: `s` = output pixels per view point (the snapshot's `pixelRatio`, or output width / view width
when capped, A-8). All on-screen sizes in dp are multiplied by `s`.

1. **Result size**: `resultFontSize(lineCount, availableHeightDp, fontScale) × s` (002 A-9), where
   the available height is the image height minus the header block and disclaimer block (in dp).
2. **Header** (FR-013): size = result size; template `share.header` with `{classifier}` = the
   localized display name (003 FR-003, no premium marker) and `{logo}` = "FaceBreak" (italic,
   untranslated); greedy wrap to `width − 2 × 0.5 × size`; first baseline at `1.25 × size`, then
   every `1.5 × size` (native); start-aligned; band from y = 0 to last baseline + 0.5 × size.
3. **Disclaimer** (FR-014): `framingLines(classifierId, lineCount)` texts, size = 0.75 × result size;
   if any line is wider than `width − 2 × 12s`, shrink down to `RESULT_FONT_SIZE_SMALL × fontScale ×
   s` then wrap; bottom-aligned with 12s bottom inset; line pitch 1.25 × size; band spans the block.
4. **Result lines** (FR-012): the displayed lines, user colour, semibold, shadow (A-20); each line
   wraps with continuation lines indented by one font size (002 FR-024); stacked upward directly
   above the disclaimer band, start-aligned with 12s inset.
5. **Fit** (FR-016): if header bottom > result top, apply A-23.
6. **Direction**: `ltr` start = left; `rtl` start = right, runs right-aligned, the italic logo run
   placed at the logical end of the last header line (visually left of the rest in RTL).
7. **Box** (FR-011): live: `frameRectToView(box, frame, output, { fit: 'cover', mirrored })`;
   still: box × (output / frameSize). The on-screen box width, radius (10) and shadow offset
   (-5, 5) are in device pixels (002 A-9), and output pixels are device pixels, so they are drawn
   unchanged; only when the A-8 cap applies are they multiplied by the cap factor `k = s /
   pixelRatio`. Colour = settings, shadow 60% black. A `Transparent` colour (alpha 0) is drawn as
   given (Edge Cases).

## §8 Files and clean-up (FR-025, FR-026)

- **Decision**: `Paths.cache/share/<token>.jpg`. Before each share the controller deletes every file
  in `cache/share/` (then writes the new one); the cold-start sweep (`src/ui/cold-start.ts`) adds
  `cache/share/`. The native module writes `<token>.jpg.part` then renames; on failure it deletes the
  part file and the adapter deletes the destination too. The current image is kept after the sheet
  closes (receivers may read late).
- **Rationale**: at most one share image at any moment (SC-004); app-private; covered by
  `expo-sharing`'s FileProvider `cache-path`.
- **Alternatives considered**: deleting on sheet close (breaks late readers, spec assumption);
  a fixed file name like native (a receiver still reading the previous image could get the new one).

## §9 Share controller (state machine)

- **Decision**: a pure reducer `shareReducer` in the core: `idle → composing → sheet → idle`, with
  effects `interaction`, `clear-files`, `compose`, `hand-off`, `delete-file`, `show-failed`. Taps in
  `composing` or `sheet` are ignored (FR-021). Outcomes: `completed`, `cancelled` → nothing shown;
  `failed` (compose or hand-off) → `show-failed` once and delete the file (FR-023). The snapshot is
  taken synchronously in the tap handler before the event is dispatched (FR-005).
- **Rationale**: double-tap guard, clean-up and message rules become Jest tests (spec Verification).

## §10 Share target port and recording fake (FR-024, FR-028)

- **Decision**: core port `ShareTarget { share(request: { fileUri, mimeType: 'image/jpeg',
  chooserTitle }): Promise<'completed' | 'cancelled'> }` (rejects on failure). The request type has
  no text, subject or URL field, so nothing else can be attached (FR-020). Production:
  `src/adapters/share/system-share-target.ts` (expo-sharing). Test: `src/testing/recording-share-target.ts`
  (marker `FACEBREAK_RECORDING_SHARE_TARGET`, stub → the system target), driven by `shareScript`
  (A-24), records each request (file exists, size, attachment count, the snapshot summary) for the
  diagnostics. Registered in `scripts/verify/release-guard/surfaces.json` in the same change.
- **`compose-fail`**: the fake also wraps the composer: on a `compose-fail` step the composer writes a
  partial file and throws, so the flow proves partial files are removed.

## §11 Privacy checks (FR-025, FR-027)

- **Decision**: `tests/repo/share-privacy.test.ts` scans `src/ui/share/`, `src/adapters/share/`,
  `modules/share-image/`, `packages/core/src/share/` and fails on: `expo-media-library`,
  `MediaStore`, `PHPhotoLibrary`, `UIImageWriteToSavedPhotosAlbum`, `fetch(`, `XMLHttpRequest`,
  `WebSocket`, `console.log` of share data, `getSharedPayloads`, `getResolvedSharedPayloadsAsync`,
  `useIncomingShare`, and any `message`/`subject`/`url` option passed to `shareAsync`. 004's
  `permissions` check already fails on photo-library permissions in the built apps.
- **No analytics**: none exists in the app (constitution); nothing in share code logs.

## §12 Rendered reference images (spec Verification, SC-003)

- **Decision**: a `goldenLevel: share` device step, like 004's still mode. The test build composes
  the core's `SHARE_REFERENCE_CASES` with the real `modules/share-image` and writes each JPEG
  (base64) and its EXIF presence into `files/golden-results.json`; `golden-device` reads it, decodes
  with `sharp`, and compares with `golden/references/share/<platform>/<case>.png`: same dimensions
  and ≤ 1% of pixels with any channel differing by more than 24 (004's per-channel tolerance). It
  also fails if any JPEG carries EXIF/GPS/XMP (FR-017). `npm run golden:record-share -- --from
  <artifact dir>` (re)records references; a changed reference must be called out in the PR
  (Principle IV style).
- **Cases** (all synthetic, A-18): `still-fit` (checkerboard working copy, fit), `still-zoom-pan`
  (zoomed and panned so grey fill shows on two sides), `live-front-mirrored` (gradient frame,
  front lens, asymmetric box), `long-result` (Face Shape style 6-line result at fontScale 1.5 on a
  narrow image), `ancestry` (two disclaimer lines), `rtl` (right-to-left layout with test-only Arabic strings and
  the Latin italic logo, A-16).
- **Bootstrap**: the first CI run has no references; the step reports `fail` with
  "no reference for <case>" and uploads results; the implement stage records them from that artifact,
  reviews each picture (recorded under "Delegated reviews"), commits, and re-runs.

## §13 Maestro observability

- **Decision**: test diagnostics (`src/testing/share-test-diagnostics.tsx`, part of the
  `recording-share-target` surface): `share-count` (hand-offs recorded), `share-attachments`
  (`images=<n> texts=<n>` of the last request), `share-outcome` (last outcome), `share-files` (files
  in `cache/share`), `share-frame-match` (`yes` when the last composed snapshot's frame sequence
  equals the sequence displayed at the tap, live only, else `n/a`), `share-interactions` (review
  streak resets, A-17).
- **Flows**: `share-still`, `share-live`, `share-availability`, `share-failure` (contracts/test-launch.md).

## §14 Performance (SC-001 ≤ 1 s to the sheet)

- **Decision**: budget on a mid-range device: measure ≤ 30 ms, compose + encode 1080x2200 JPEG q100
  ≈ 150–300 ms (Android `Bitmap.compress` at q100 is the largest part), still region decode
  ≤ 200 ms, `shareAsync` presentation ≈ 200 ms. CI bound in the flows: tap → `share-count`
  incremented < 3 s. Reference-device measurement after merge, as in 004 §13.

## Validation log

- **2026-12-18, implement stage, iteration 1 (Windows host)**: `npx tsc -b` clean;
  `npx eslint . --max-warnings 0` clean; full Jest 208 suites, 2875 tests pass (core, app, tooling,
  golden); `npm run verify:fast` PASS (typecheck, lint, core-boundary, unit, release-guard with the
  `recording-share-target` surface, golden-preflight; `secrets` not run because gitleaks is not
  installed on this host; device checks not run in fast mode; iOS unavailable on Windows).
- **Quickstart §1–§3 walk (T085)**: every scenario-map row has a passing test or flow.
  - US1: `share-still.yaml`, the StillScreen share tests, and the composition tests.
  - US2: `share-live.yaml` with `share-frame-match`, the pipeline `frame` pairing test, and the
    `use-live-session` test (50 taps paired, window kept across a share pause).
  - US3: `share-availability.yaml` and the `liveShareControl`/`stillShareControl` tests.
  - US4: `share-failure.yaml`, the controller tests, the privacy repo test, and the `permissions`
    fixture test.
  - SC rows: `share-still.yaml` asserts `share-last-ms` < 3000; the ten-share reducer invariant
    test covers SC-004; the FR-016 longest-result tests cover SC-005; `share-availability.yaml` keeps
    `share-count` at 0 (SC-006).
  - quickstart §2 said "five images per platform"; corrected to six (six cases).
- **SC status after iteration 1**:
  - SC-002, SC-004, SC-005 and SC-006: proven in Jest; Maestro confirmation comes with the CI run.
  - SC-003: pending. `golden-share-*` will fail with "no reference" on the first CI run until the
    references are recorded (T081).
  - SC-001: CI bound `share-last-ms` < 3000 ms is not yet observed (no CI run yet). The device
    figure is "not measured" until the reference-device check (quickstart §4).
- **Not done in this stage (CI-dependent, not maintainer-blocked)**:
  - T080: EXIF scan on device, done by `golden-share-*` in the first CI run.
  - T081: record and review the twelve reference images from that run's artifacts.
  - T083: the CI run itself, which belongs to the pipeline's CI stage.

## Delegated reviews

- **2026-12-18, plan stage: English share strings** (FR-004, FR-013, FR-019, FR-023). Reviewed:
  `bar.share` "Share"; `share.header` "{classifier} prediction brought to you by {logo}";
  `share.chooserTitle` "Send to…"; `share.failed` "Failed to share image". Checked: native
  `strings.xml` wording (`send_to_title`, `failed_to_share_image_exception`, `brought_to_you_by`) is
  kept verbatim except that the header becomes one template with placeholders (A-15); "Send to…"
  uses the single ellipsis character as native; "FaceBreak" is a placeholder, never in a translatable
  string; no technical detail in the failure text. Decision: approved as written.
- **2026-12-18, implement stage: share-live fixture pair** (A-30, 005 US2). Reviewed: the output of
  `shareLiveFixtures` on the committed manifest and reference sets, `age/pipeline-03` then
  `age/pipeline-02`. Checked:
  - both are synthetic or consented fixtures already in tombarreras/faces-ml-models; no new image
    is added;
  - both contain a face in the default, x86_64 and ios pipeline sets;
  - their AgeModel5 top labels differ in every set (100 against 8, 8 and 12), so alternating them
    changes the lines every frame.
  Decision: approved; approvedBy "claude (delegated by tombarreras)".
- **2026-12-18, implement stage: test-only RTL strings** (`RTL_TEST_STRINGS` in
  `packages/core/src/share/reference.ts`, A-16). Reviewed: the fixed Arabic header template,
  classifier name and result lines used only by the `rtl` reference case. Checked:
  - they are not shipped as a translation;
  - they include the `{logo}` placeholder, so "FaceBreak" stays Latin italic;
  - they use joining letters, so the reference image shows Arabic shaping;
  - no user data is involved.
  Decision: approved.
- **2026-12-19, CI stage: Android share references** (T081, §12, SC-003). Reviewed: the six JPEGs
  that the `golden-share-android` step wrote in CI run 50460370008 (artifact `verify-android`,
  `golden/android/share/`), recorded with `npm run golden:record-share` into
  `golden/references/share/android/*.png`. Checked each image:
  - `still-fit`: header "Age prediction brought to you by *FaceBreak*" with the logo in italics,
    the checkerboard fitted between grey fill bands, the green box, "Apparent age: 35"
    and the two-line disclaimer on its band; nothing cut off.
  - `still-zoom-pan`: the zoomed gradient with grey fill above and to the left (two sides), and the
    box at the same place on screen.
  - `live-front-mirrored`: the gradient mirrored (pink at the top left) and the box, near the frame's
    left edge, drawn at the right edge and cut by the cover crop as on screen; the text is not mirrored.
  - `long-result`: the narrow view at font scale 1.5; the header wraps over four lines; all five
    Face Shape lines wrap with a hanging indent and are all present; the blank line is kept; the
    disclaimer wraps over three lines. The result lines are drawn over the photo as on screen.
  - `ancestry`: the three ancestry lines wrap and all show; the disclaimer block has both lines
    (entertainment and "A guess from a face, not a DNA test.").
  - `rtl`: header, result and disclaimer are right-aligned and read right to left; the Arabic is
    shaped (joined letters), "FaceBreak" stays Latin, italic in the header.
  - None of the images shows a real face (synthetic fixtures only, A-18); EXIF was checked absent by
    the same step.
  Decision: approved; approvedBy "claude (delegated by tombarreras)".
- **2026-12-19, CI stage: iOS share references** (T081, §12, SC-003). Reviewed: the six JPEGs that
  `golden-share-ios` wrote in CI run 50494006838 (artifact `verify-ios`, `golden/ios/share/`), after
  the A-38 and A-39 fixes, recorded with `npm run golden:record-share` into
  `golden/references/share/ios/*.png`. Compared case by case with the approved Android set:
  - `still-fit`, `still-zoom-pan`, `ancestry`: same layout as Android in the iOS system font; the
    header with italic *FaceBreak*, the box, every result line and the disclaimer; nothing cut off.
  - `live-front-mirrored`: mirrored in the photo only; the text reads normally.
  - `long-result`: as Android, except that "(0%/0%/0%/0%)" breaks before its ")" because the iOS
    font is wider (A-39); every line is present and nothing is cut off.
  - `rtl`: right-aligned and shaped; *FaceBreak* is Latin italic with a narrow but visible space
    before "من" (about 5 px, against 12 px for "by *FaceBreak*"); the rest of the gap is taken by the
    final letter's tail, which 008 can tune with real right-to-left locales (A-39).
  - No real faces (synthetic fixtures, A-18). The same run's step found no Exif, GPS or XMP in any of
    the six JPEGs (FR-017, A-38).
  Decision: approved; approvedBy "claude (delegated by tombarreras)".
