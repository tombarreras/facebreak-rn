# Contract: Face Detector Native Module

Local Expo module at `modules/face-detector/` (Expo Modules API, autolinked by `expo prebuild`).
Kotlin on Android, Swift on iOS. It wraps Google ML Kit face detection, which the app already links
through `@react-native-ml-kit/face-detection` 2.0.1 (same Maven artifact and CocoaPod, no new native
binary). It has no business rules: it turns an RGBA buffer into face boxes (Principle II).

## JavaScript API

`modules/face-detector/index.ts`:

```ts
export interface FaceDetectorOptions {
  readonly performanceMode: 'fast' | 'accurate';
  readonly minFaceSize: number;          // 0.1 (FR-012)
}
export interface FaceBox { readonly left: number; readonly top: number; readonly right: number; readonly bottom: number; }

/** Faces in an RGBA8 image (length width*height*4), in detector order, integer pixel coordinates. */
export function detectFaces(rgba: Uint8Array, width: number, height: number, options: FaceDetectorOptions): Promise<FaceBox[]>;
```

The app-side adapter `src/adapters/face-detection/live-detector.ts` binds it to the core port:
`(frame: Frame) => detectFaces(copy.data, copy.width, copy.height, { performanceMode, minFaceSize: 0.1 })`,
where `copy` is the frame scaled down (nearest neighbour) so its longest side is at most 320 px
(`DETECT_MAX_SIZE`, research A-51); the boxes are scaled back to the frame's size.

## Native behaviour

| | Android | iOS |
|---|---|---|
| Input | `Bitmap.createBitmap(w, h, ARGB_8888)` + `copyPixelsFromBuffer` (RGBA byte order is what `ARGB_8888` stores in memory) → `InputImage.fromBitmap(bitmap, 0)` | `CGImage` from the RGBA bytes (`kCGImageAlphaPremultipliedLast`, 8 bpc) → `UIImage` → `MLKVisionImage`, orientation `.up` |
| Options | landmarks, contours, classification NONE; `setMinFaceSize`; FAST or ACCURATE | same, through `FaceDetectorOptions` |
| Detectors | one per performance mode, created lazily, closed in `OnDestroy` | same |
| Threading | ML Kit's background executor; the promise resolves off the JS thread | ML Kit async `process`; resolve on completion |
| Output | `boundingBox` (`android.graphics.Rect`, already integers) | `frame` rounded with `lround` to match |

Errors reject the promise with code `ERR_FACE_DETECTION` and the ML Kit message. The JS layer never
shows that message to the user (Edge Cases); the pipeline counts it as a failed frame.

The module does not keep, write or log frame bytes (FR-021). The buffer is released as soon as the
bitmap or image is built.

## Constraints

- No new `.so` libraries: the 16 KB check (009) keeps passing. If it ever reports an ML Kit library,
  that is a 009 issue, not a reason to skip the check.
- iOS simulator: ML Kit links only for x86_64 simulators (001 research A-13 outcome). The test build
  already builds x86_64 first, so live detection works in iOS Maestro flows.
- Jest: the module is mocked in `jest` setup (`modules/face-detector/__mocks__`) and the app tests use
  a fake detector port instead.
