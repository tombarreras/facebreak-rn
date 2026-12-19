# Contract: Still Screen (UI adapter)

Route `app/still.tsx` (`/still?source=library|camera`), component `src/ui/still/StillScreen.tsx`, hook
`src/ui/still/use-still-session.ts`, store `src/ui/still/still-store.ts`. A thin adapter: every
decision comes from `stillReducer` / `stillView` (contracts/still-core.md). Extends 002's
[live-screen.md](../../002-live-camera-classification/contracts/live-screen.md) layout and styles.

## Layout

Same frame as the live screen (A-23): `SafeAreaView` (`testID="still-screen"`), an image area
(`still-image-area`, black, `overflow: hidden`, measured with `onLayout`), and the 60 dp bottom bar.

Inside the image area, back to front:
1. `#444444` background filling the whole area (the dark-grey fill outside the image, FR-016, FR-024);
2. the image (`still-image`): RN `Image` of the working copy, laid out at the fit-centred size and
   centred, `resizeMode="stretch"` (the layout already has the image's aspect), transformed on the UI
   thread by `translateX = panX`, `translateY = panY`, `scale = zoom` (about its own centre);
3. `FaceBoxOverlay` (002) fed `frameBoxToView(box, plan, view)`, `still-face-box`; hidden while
   `gesture` or while a request issued by a gesture is outstanding (FR-015);
4. `ResultText` (002) with `testID="still-result"`, plus `ResultFraming` (003) — result lines of the
   latest applied face outcome; unchanged during a gesture;
5. `still-no-face`: visible text `still.noFace` in the result position (spec difference 3, FR-012);
6. "Analysis unavailable" banner (002 styles) `still-analysis-unavailable` + `still-analysis-retry`
   (FR-027);
7. `still-loading`: activity indicator + `still.loading` + `still-loading-cancel` (A-11, A-40: from the request until the image is prepared);
8. `still-open-failed`: message `still.openFailed`; with no image, a centred panel with
   `still-open-failed-ok`; with an image, a dismissible banner (A-25);
9. permission overlay (A-12): 002's `PermissionScreens` in the current mode plus
   `still-permission-close`;
10. test diagnostics (test builds only).

Top bar: `topBarEntries(built)` as on live (premium status 006, settings 007) — hidden until built.

## Bottom bar

`BottomBar` (002) with `stillBottomBarEntries`. New `live` entry (MaterialIcons `videocam`,
`testID="bar-live"`). All icon buttons get `accessibilityLabel`: `bar.live`, `bar.gallery`,
`bar.takePicture` (also applied on the live screen). The classifier picker is 002/003's
`ClassifierPicker` bound to the shared `SelectionController` (research §8); choosing a locked entry
calls `OpenPremium` and leaves the still state untouched (FR-018).

## Gestures (research §5)

- `GestureHandlerRootView` wraps the app in `app/_layout.tsx`.
- `Gesture.Simultaneous(Gesture.Pinch(), Gesture.Pan().minPointers(1).maxPointers(2))` on the image area.
- `onBegin` (first finger) → `runOnJS(dispatch)({ type: 'gesture-started' })`.
- Pinch `onUpdate`: `ratio = e.scale / previousScale`; `zoom = pinchStepWorklet(zoom, ratio)`.
- Pan `onChange`: `panX += e.changeX`, `panY += e.changeY` (unbounded).
- When the last pointer lifts (`onFinalize` with `numberOfPointers === 0` across both) →
  `runOnJS(dispatch)({ type: 'gesture-ended', viewport: { zoom, panX, panY } })` once.
- Shared values are reset from the store when a new image is prepared or the viewport is set by the
  reducer (`relayout`, presets).

## Lifecycle

| Trigger | Event |
|---|---|
| route first focused with `source` | `acquire-requested {kind}` (native `loadOrGetImage`) |
| `onLayout` of the image area, `PixelRatio.get()` | `view-resized` |
| `SelectionController` change | `classifier-changed` |
| opening Settings / Premium / Share from this screen | `opened {route}` |
| `useFocusEffect` regained after `opened` | `focus-returned {settingsKey}` |
| `bar-live`, Android hardware back (`BackHandler`) | `live-tapped` |
| `exit-to-live` effect | `router.back()` (or `router.replace('/')` when there is no history) |
| app background / foreground | nothing (state is in memory, FR-019) |

Effects are run by `use-still-session.ts`: `acquire` → `ImageSource.acquire`; `prepare` →
`prepareImage(uri, cache/still/<token>.jpg)` then delete the source copy when `isAppCacheUri`;
`open-image`/`close-image` → module handles; `classify` → `renderPlan` → `renderViewport` → `Frame`
(`sourceId: 'still'`, `sequence: seq`) → `classifyStill` with the shared model cache and
`createDetector(settings.performanceMode)` (FR-025); `delete-file` → `expo-file-system`; `announce` →
`AccessibilityInfo.announceForAccessibility` through `AnnouncementGate.offerOneOff`.

Cold start (`app/_layout.tsx`, before rendering routes): delete `Paths.cache/still/` and
`Paths.cache/ImagePicker/` (FR-022), errors ignored.

## Live screen changes

- `BUILT_FEATURES` gains `gallery` and `take-picture`.
- `bar-gallery` → `router.push('/still?source=library')`; `bar-take-picture` →
  `router.push('/still?source=camera')`. The live camera is released by 002's focus handling while the
  still route is on top, and restarts on return.
- Gallery on the permission screens (002 `galleryBuilt`) pushes the same route.

## Accessibility

- `still-result`: label `"<classifier name>. <lines>"`; `still-no-face`: `accessibilityRole="text"`,
  label `still.noFace`; banners are `accessibilityLiveRegion="polite"` on Android.
- Each applied outcome is announced once (FR-026, A-19); superseded ones never.
- The image is `accessible={false}`; the image area has `accessibilityHint` none (gestures are
  optional; every outcome is reachable without them except choosing a non-default face).
- Touch targets ≥ 48 dp (002 rule).

## Strings (English, owned by this spec; 008 translates)

| Key | English |
|---|---|
| `still.noFace` | No face found. Try zooming in, or choose another photo. |
| `still.openFailed` | Couldn't open this image. |
| `still.loading` | Opening photo… |
| `still.cancel` | Cancel |
| `still.permission.close` | Close |
| `common.ok` | OK |
| `bar.live` | Live camera |
| `bar.gallery` | Choose a photo |
| `bar.takePicture` | Take a picture |

Reviewed under "Delegated reviews" in research.md. "Analysis unavailable" and "Try again" are 002's.

## testIDs

`still-screen`, `still-image-area`, `still-image`, `still-face-box`, `still-result`, `still-no-face`,
`still-analysis-unavailable`, `still-analysis-retry`, `still-loading`, `still-loading-cancel`,
`still-open-failed`, `still-open-failed-ok`, `still-permission-close`, `bar-live`, `bar-gallery`,
`bar-take-picture`, `bar-share` (005), plus 002/003's picker IDs (`classifier-picker`,
`classifier-option-<id>`) and framing IDs.
