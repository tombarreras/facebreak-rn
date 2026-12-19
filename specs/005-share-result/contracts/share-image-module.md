# Contract: Local Expo Module `modules/share-image`

Native adapter with no business rules (Principle II): measure text, draw a `ShareComposition`, encode
JPEG. Same layout as `modules/face-detector` and `modules/still-image`
(`expo-module.config.json`, `index.ts`, `__mocks__/index.ts` or `mock.ts`, `android/`,
`ios/` + podspec), autolinked by prebuild. Framework APIs only (Android `Canvas`/`Paint`/
`BitmapRegionDecoder`; iOS CoreGraphics/CoreText/ImageIO); no third-party dependency and no `.so`
(16 KB check unaffected).

## TypeScript API (`modules/share-image/index.ts`)

```ts
export interface MeasureItem { readonly text: string; readonly weight: 'regular' | 'semibold'; readonly italic: boolean }

/** Advance widths in px at `sizePx`, one per item, same order. Synchronous (expo `Function`). */
export function measureText(items: readonly MeasureItem[], sizePx: number): number[];

/**
 * Draws `composition` and writes a JPEG to `destPath` (file:// URI in Paths.cache/share).
 * `frameRgba` is required when `composition.photo.kind === 'frame'` (length width*height*4), else omitted.
 */
export function composeShareImage(composition: ShareComposition, destPath: string, frameRgba?: Uint8Array): Promise<{ width: number; height: number; bytes: number }>;
```

The wrapper validates: `1 ≤ width, height ≤ 4096`; RGBA length; `destPath` inside the app cache
`share/` folder (`isShareCacheUri`); returned size equals the composition. Frame bytes are passed as
`ByteArray` (Android) / `Data` (iOS), copied on the JS thread (002 A-43, A-45).

## Drawing order (FR-010)

1. Fill `background`.
2. Photo: `frame` → bitmap from RGBA, drawn into `dest` with bilinear filtering, flipped
   horizontally around the output centre when `mirrored`; `working-copy` → decode only
   `source` (Android `BitmapRegionDecoder` + `inSampleSize` so the decoded region is ≥ dest size;
   iOS `CGImageSourceCreateImageAtIndex` + `cropping(to:)`), draw into `dest`; null plan → fill only.
3. Box: shadow stroke offset by `shadow.dx/dy` in `shadow.color`, then the stroke in `color`;
   `RectF` round rect / `CGPath(roundedRect:)`, stroke centred on the rect.
4. Bands.
5. Text runs in order: system font (`Typeface.DEFAULT` / `DEFAULT_BOLD`-equivalent semibold
   `Typeface.create(DEFAULT, 600, italic)` on API 28+, bold below; iOS
   `UIFont.systemFont(ofSize:weight:)` with the italic trait), `align` left/right at `x`, baseline
   `baseline`, colour, optional shadow (`Paint.setShadowLayer` / `CGContext.setShadow`). Text is
   shaped by the platform (BiDi, ligatures); never mirrored.
6. Encode JPEG quality 100: Android `Bitmap.compress(JPEG, 100)`; iOS `CGImageDestination`
   `public.jpeg`, `kCGImageDestinationLossyCompressionQuality: 1.0`, no metadata dictionary.
   Written to `<destPath>.part`, flushed, renamed to `destPath`.

`measureText` uses the same fonts as step 5 (`Paint.measureText` / `CTLineGetTypographicBounds`).

## Errors

| Code | When |
|---|---|
| `ERR_SHARE_INPUT` | invalid composition, size, RGBA length, or path outside `cache/share` |
| `ERR_SHARE_DECODE` | the working copy is missing or cannot be decoded |
| `ERR_SHARE_RENDER` | out of memory or any drawing failure |
| `ERR_SHARE_WRITE` | encode, write or rename failed (disk full) |

On any error the `.part` file is deleted and nothing is left at `destPath`. The adapter maps every
error to the controller's `compose-failed`; the message never reaches the user (FR-023).

## Privacy (FR-017, FR-025, FR-027)

No bytes are logged, sent, or written anywhere but `destPath`; no EXIF/GPS/XMP is written; the
module never touches `MediaStore` or `PHPhotoLibrary`.

## Jest mock

Pure TypeScript: `measureText` returns `0.55 × size × length` (italic and semibold 5 % wider);
`composeShareImage` validates like the wrapper, records the composition, and writes a small marker
file to the fake file system (004 `fake-file-system.ts`), so app tests see exactly one file.
`compose-fail` simulation lives in the recording fake, not the mock.
