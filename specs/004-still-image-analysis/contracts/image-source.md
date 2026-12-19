# Contract: Image Source (FR-001 to FR-005, FR-020, FR-021)

One port for every way a still image enters the app: the system photo picker, the system capture UI,
and test fixtures (Principle III). Types are in data-model.md § Image source; this file fixes
behaviour.

## Core port (`packages/core/src/still/image-source.ts`)

```ts
export interface ImageSource {
  /** Never rejects: failures are `{ type: 'error' }`. */
  acquire(request: ImageRequest): Promise<ImageSourceResult>;
}
export function parseImageScript(text: string): ImageScriptStep[]; // throws ImageScriptError on an empty item
```

Rules:
- `request.saveToLibrary` is the literal `false`; no adapter has a code path that writes to the photo
  library or shared storage (FR-003, SC-006).
- A returned `uri` is a `file://` URI inside the app's cache directory. The app may delete it
  (research A-14); it is never the user's original.
- The result for a request that is no longer the latest (the user cancelled the loading indicator, or
  left the still screen) is ignored by the reducer and its file deleted.

## Production adapter (`src/adapters/still/picker-image-source.ts`)

| Kind | Call | Mapping |
|---|---|---|
| `library` | `ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsMultipleSelection: false, allowsEditing: false, quality: 1, exif: false, base64: false })` | `canceled` → `cancel`; `assets[0].uri` → `image` (`origin: 'library'`); thrown error → `error 'failed'` |
| `camera` | `ImagePicker.launchCameraAsync({ same options })` | as above with `origin: 'camera'`; "camera unavailable" → `error 'unavailable'`; missing permission → `error 'permission'` |

The adapter checks `ImagePicker.getCameraPermissionsAsync` only through 002's `PermissionAdapter`
(`src/adapters/camera/permissions.ts`); it never requests photo-library permission (FR-002).

Config (`app.config.ts`):
- plugin `['expo-image-picker', { photosPermission: false, cameraPermission: CAMERA_USAGE_DESCRIPTION, microphonePermission: false }]`;
- `android.blockedPermissions`: `READ_EXTERNAL_STORAGE`, `WRITE_EXTERNAL_STORAGE`, `READ_MEDIA_IMAGES`,
  `READ_MEDIA_VIDEO`, `READ_MEDIA_VISUAL_USER_SELECTED`, `ACCESS_MEDIA_LOCATION`, `RECORD_AUDIO`
  (all prefixed `android.permission.`).
- `app-config.test.ts` asserts both, and that iOS `infoPlist` has no `NSPhotoLibraryUsageDescription`
  or `NSPhotoLibraryAddUsageDescription`.

## Test adapter (`src/testing/scripted-image-source.ts`)

Release-guard surface `scripted-image-source` (004 FR-020), marker `FACEBREAK_SCRIPTED_IMAGE_SOURCE`.
Stub `src/testing-stub/scripted-image-source.ts` exports the same factory and returns the production
adapter.

```ts
export function createImageSource(options: { library?: string; capture?: string }, real: ImageSource): ImageSource & {
  readonly requests: Readonly<Record<ImageSourceKind, number>>;
  readonly libraryWrites: number; // requests whose saveToLibrary is not the literal false, counted at runtime (research A-42)
  readonly missingFixtures: number; // scripted fixture steps not bundled in this build (still-large skip, research A-41)
};
```

- With neither script set, the real adapter is used (a test build can still use the real picker by
  hand).
- With a script for a kind, each request takes the next step: `fixture` → copy the bundled fixture's
  first frame file (`FIXTURE_ASSETS`, through `bundledFileUri`) to
  `Paths.cache/ImagePicker/scripted-<n>.<ext>` and answer `image` with `origin: 'fixture'`; `cancel` →
  `cancel`; `error` → `error 'failed'`. Exhausted → `cancel`. A fixture not bundled → `error 'failed'`
  with the fixture ID in the message (the still screen then shows `still-open-failed`).
- No system UI is shown; works on emulators and simulators (FR-020).
- Copy, not reference: the copy goes through `prepareImage` and is deleted exactly like a picker copy.
