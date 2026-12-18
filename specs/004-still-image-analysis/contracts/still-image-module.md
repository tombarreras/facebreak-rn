# Contract: Local Expo Module `modules/still-image`

Native adapter with no business rules (Principle II): decode, orient, downscale, composite onto grey,
encode; and render a planned viewport to RGBA. Same layout as 002's `modules/face-detector`
(`expo-module.config.json`, `index.ts`, `__mocks__/index.ts`, `android/`, `ios/` + podspec), autolinked
by prebuild. Adds no `.so` of its own (16 KB check unaffected) and no third-party dependency
(framework `android.media.ExifInterface`, ImageIO / CoreGraphics only).

## TypeScript API (`modules/still-image/index.ts`)

```ts
export interface PrepareOptions {
  readonly maxSide: number;     // 4096
  readonly fill: string;        // '#444444'
  readonly quality: number;     // 95 (JPEG, 0–100)
}
export interface PreparedImage { readonly width: number; readonly height: number }
export interface ViewportPlan {
  readonly frameWidth: number;
  readonly frameHeight: number;
  readonly source: { left: number; top: number; right: number; bottom: number } | null;
  readonly dest: { left: number; top: number; right: number; bottom: number } | null;
}

/** Decodes `sourceUri`, applies EXIF orientation (1–8), caps the longest side, composites onto `fill`, writes JPEG to `destPath`. */
export function prepareImage(sourceUri: string, destPath: string, options: PrepareOptions): Promise<PreparedImage>;
/** Decodes a prepared working copy once and keeps it in native memory. */
export function openImage(path: string): Promise<number>;
/** RGBA8 bytes, length frameWidth × frameHeight × 4, opaque. */
export function renderViewport(handle: number, plan: ViewportPlan, fill: string): Promise<Uint8Array>;
/** Frees the decoded image. Idempotent; unknown handles are ignored. */
export function closeImage(handle: number): Promise<void>;
```

The TypeScript wrapper validates plan sizes (`frameWidth, frameHeight ≥ 1`, `≤ 2048`) and the returned
length, like `detectFaces` does.

## Errors

| Code | When |
|---|---|
| `ERR_IMAGE_DECODE` | the file is missing, empty, not an image, or a format the OS cannot decode (A-15) |
| `ERR_IMAGE_WRITE` | the working copy cannot be written |
| `ERR_IMAGE_HANDLE` | `renderViewport` on a closed or unknown handle |
| `ERR_IMAGE_RENDER` | out of memory or any other failure while rendering |

`prepareImage` failures map to the reducer's `prepare-failed` (FR-007); `renderViewport` failures map
to the `failed` outcome (FR-027). Nothing is partially written: the destination is written to a
temporary name and renamed.

## Behaviour per platform

| Step | Android | iOS |
|---|---|---|
| Bounds | `BitmapFactory.Options.inJustDecodeBounds` | `CGImageSourceCopyPropertiesAtIndex(0)` |
| Decode + downsample | power-of-two `inSampleSize` keeping the edge ≥ `maxSide` when the source is larger; `ARGB_8888` | `CGImageSourceCreateThumbnailAtIndex(0)` with `…FromImageAlways`, `…WithTransform`, `ThumbnailMaxPixelSize = maxSide` |
| Orientation | `ExifInterface(stream).getAttributeInt(TAG_ORIENTATION)` → `Matrix` (2 mirror, 3 rot 180, 4 flip, 5 transpose, 6 rot 90, 7 transverse, 8 rot 270) | done by `…WithTransform` |
| Final size | scaled (filtered) so `max(w, h) ≤ maxSide`; never upscaled | as decoded |
| Alpha | drawn onto an opaque `fill` canvas | drawn into an opaque `fill` `CGContext` (no alpha) |
| Encode | `Bitmap.compress(JPEG, quality)` | `CGImageDestination` `public.jpeg`, `kCGImageDestinationLossyCompressionQuality = quality/100` |
| Render | `Bitmap(frameW, frameH)`, `Canvas.drawColor(fill)`, `drawBitmap(img, srcRect, dstRectF, Paint(FILTER_BITMAP_FLAG))`, `copyPixelsToBuffer` | `CGContext` RGBA premultipliedLast, scale 1, fill, `interpolationQuality = .default`, draw the cropped `CGImage` into `dest` (flipped y), copy bytes |
| Threading | expo `AsyncFunction` (module queue) | expo `AsyncFunction` |

Privacy (FR-021): no bytes are logged, sent or written anywhere except `destPath`; the module never
touches `MediaStore` or `PHPhotoLibrary`.

## Jest mock (`modules/still-image/__mocks__/index.ts`)

Pure TypeScript: `prepareImage` reads a PNG from the fake file system with `decodePngToRgba`, applies a
fake orientation table keyed by file name, and records calls; `renderViewport` renders the plan with
the core's nearest-neighbour reference renderer (`still/reference-render.ts`, test support only), so
app tests exercise the real plan maths.
