# Contract: Share in the Live and Still Screens

## Bottom bar (FR-001 to FR-004)

- `BUILT_FEATURES` gains `share` (src/config/built-features.ts). 002's `bottomBarEntries` and 004's
  `stillBottomBarEntries` already place `share` last and hide it on live when the camera does not run
  (permission denied, no camera; inventory §2). No ordering change.
- `BottomBar` gains `controls?: Partial<Record<ActionId, { enabled: boolean; busy: boolean }>>`. The
  share entry (`testID="bar-share"`, icon `share`, 48 dp target) has
  `accessibilityLabel = messages('bar.share')`, `accessibilityState = { disabled: !enabled, busy }`,
  `disabled={!enabled}` and 40 % opacity when disabled; `onPress` is not called when disabled.

## Hook `src/ui/share/use-share.ts`

```ts
function useShare(deps: {
  composer: ShareComposer;        // adapter: snapshot → measure → compose → native → fileUri
  target: ShareTarget;            // system or recording fake
  files: ShareFiles;              // clear, delete, count (adapters/share/share-files.ts)
  interactions: InteractionSink;
  messages: Messages;
  onSheetChange?: (open: boolean) => void;   // live: share-started / share-ended
}): { busy: boolean; failedNotice: number; share(snapshot: ShareSnapshot | null): void };
```

Runs `shareReducer` effects in order; one instance per screen. `share(null)` is a no-op. Effects of a
stale token are ignored. Unmounting while composing lets the work finish and deletes the file only on
failure (the next share or cold start removes the rest).

## Live screen (US2, US3)

- The tap handler reads the current `LiveViewState` (the external-store snapshot rendered this frame)
  and builds the snapshot synchronously before dispatching: `viewSize` = the `live-preview` layout,
  `pixelRatio` = `PixelRatio.get()`, `lens`, the classifier, settings, `messages`, direction
  `ltr` (008 supplies RTL).
- `onSheetChange(true)` dispatches `share-started`; `false` dispatches `share-ended`. The camera
  restart after a share pause keeps the averaging window (A-13).
- Share visibility/enabled from `liveShareControl`.

## Still screen (US1, US3)

- Snapshot from `stillShareSnapshot(state, view, …)`: the working copy, viewport, view size (the
  `still-image-area` layout), pixel ratio, displayed box and lines.
- Share does not change `awayRoute`, viewport, classifier or result (FR-009); returning from the
  sheet does not re-classify (004's rule: only Settings returns re-classify).

## Failure banner (FR-023; A-12)

`src/ui/share/ShareFailedBanner.tsx`: `testID="share-failed"`, text `messages('share.failed')`,
`accessibilityLiveRegion="polite"` and one `AccessibilityInfo.announceForAccessibility` per failure,
shown for 4 s above the bottom bar, non-blocking, keyed by `failedNotice`. Used by both screens.

## Strings (app-own, English; 008 translates)

| Key | English | Use |
|---|---|---|
| `bar.share` | Share | control label (FR-004) |
| `share.header` | {classifier} prediction brought to you by {logo} | image header (FR-013); `{logo}` = italic "FaceBreak" |
| `share.chooserTitle` | Send to… | Android chooser title (FR-019); iOS has none |
| `share.failed` | Failed to share image | failure banner (FR-023) |

Reviewed under "Delegated reviews" in research.md.

## Adapters

| File | Role |
|---|---|
| `src/adapters/share/share-files.ts` | `shareFilePath(token)`, `clearShareCache()`, `deleteShareFile(uri)` (refuses outside `cache/share`), `countShareFiles()`, sweep added to `sweepOnColdStart` |
| `src/adapters/share/share-composer.ts` | `textToMeasure` → `measureText` → `composeShare` → `composeShareImage`; passes frame bytes for live |
| `src/adapters/share/system-share-target.ts` | `Sharing.shareAsync(fileUri, { mimeType, UTI, dialogTitle })` → `'completed'`; rejects on error. No other option is ever passed |
| `src/ui/app-services.ts` | `interactions: InteractionSink` (no-op until 007) |
