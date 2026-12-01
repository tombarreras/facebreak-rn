# Contract: 16 KB page-size checks

Covers FR-001 to FR-006. Decisions: research R-1, R-2, R-3, A-18, A-19.

## Check `native-16kb` (static, after the Android build)

- **Definition**: `{ id: 'native-16kb', modes: ['full'], macOnly: false, dependsOn: ['build-android'],
  device: false, platform: 'android', ciJob: 'android-build' }`.
- **Inputs**:
  1. `artifacts/build/android/app-test.apk` (always; written by `build-android`).
  2. A local release package when present: `FACEBREAK_RELEASE_PACKAGE` (path to `.apk` or `.aab`), or
     else every `.apk`/`.aab` in `artifacts/build/android/release/`. CI sets neither (A-1).
  3. The AARs of the app's resolved `releaseRuntimeClasspath`, listed by
     `gradlew -I scripts/verify/android/native-libs.init.gradle :app:facebreakNativeLibs -q` in
     `android/`. Output, one per line: `FACEBREAK_AAR <group:name:version> <absolute path>`.
  4. `.so` files under `node_modules/*/android/**` and `node_modules/@*/*/android/**` (prebuilt by npm
     packages), for attribution and ELF checks.
- **Rules** (per library, per ABI):
  | Rule | Applies to | Fail text |
  |------|-----------|-----------|
  | every `PT_LOAD` has `p_align >= 16384` | all sources | `<lib> (<abi>, <origin>): segment alignment <n> < 16384` |
  | entry is STORED | APK/AAB | `<lib> (<abi>, <origin>): stored compressed in <package>; cannot be loaded in place` |
  | entry data offset % 16384 == 0 | APK/AAB | `<lib> (<abi>, <origin>): zip offset <n> is not 16 KB-aligned in <package>` |
  | ELF parses (magic, class, program headers) | all | `<lib> (<abi>): not a valid ELF file` |
  | package has ≥ 1 library | APK/AAB | `no native libraries found in <package>` |

  The first three rules apply to 64-bit ABIs (`arm64-v8a`, `x86_64`) only: 16 KB pages exist only on
  64-bit devices. A 32-bit library (`armeabi-v7a`, `x86`) that misses one is listed with verdict
  `not-applicable` and its text under "Not applicable" in `report.md`, never as a failure; it must
  still parse as ELF (research A-34).
- **Statuses**: `pass` when every rule holds for every library; `fail` with the first problem as the
  reason and `(+n more)`; `not-run` only when `build-android` did not pass (dependency rule from 001).
  If the Gradle listing fails, the check fails naming the step (a missing AAR scan is never a pass). It also fails when the listing finds no AARs at all, or when the
  lenient artifact view reports an AAR it could not resolve (`FACEBREAK_AAR_FAILURE` lines).
- **Outputs**: `artifacts/verify/native-16kb/report.json` (data-model "Native library report") and
  `report.md` (a table: library, ABI, origin, alignment, storage, offset, verdict). The verify summary's
  details link the report. The CI step summary gets one line: `native-16kb: <n> libraries, <abis>,
  <pass|fail>`.

## Core API (`packages/core/src/native/`)

```ts
export interface ElfLoadInfo { readonly elfClass: 32 | 64; readonly loadAligns: readonly number[] }
export function readElfLoadAligns(bytes: Uint8Array): ElfLoadInfo;            // throws NativeFormatError
export interface ZipEntry { readonly name: string; readonly method: number; readonly dataOffset: number;
  readonly compressedSize: number; readonly uncompressedSize: number }
export function listZipEntries(bytes: Uint8Array): ZipEntry[];                  // central directory + local headers
export const PAGE_16K = 16384;
export function judgeLibrary(input: { name: string; abi: string; source: 'apk' | 'aab' | 'aar';
  origin: string; elf: ElfLoadInfo | Error; entry?: ZipEntry }): NativeLibrary;
export function nativeReport(packages: readonly string[], libraries: readonly NativeLibrary[]): NativeLibraryReport;
```

ZIP64 is supported for the central directory (APKs can exceed 4 GB entries only in theory; AABs use it).
Inflating deflated AAR entries is done by the runner with `node:zlib`, not by the core.

## Check `e2e-android-16kb` (device, CI job `android-16kb`)

- **Definition**: `{ id: 'e2e-android-16kb', modes: ['full'], macOnly: false, dependsOn: ['build-android'],
  device: true, platform: 'android', ciJob: 'android-16kb' }`. Locally it runs only when the attached
  device or emulator reports a 16 KB page size; otherwise `not-run` with reason
  `no 16 KB-page device (getconf PAGE_SIZE = 4096)`.
- **Precondition**: `adb shell getconf PAGE_SIZE` must print `16384`. In CI (`CI` set and
  `--job android-16kb`), any other value is `fail` (misconfigured image); if the emulator could not
  start, the job writes `not-run` with the reason and a `::warning` annotation, never `pass` (FR-005).
- **Flows**: every flow in `e2e/flows/` whose `tags` include `16kb`, run with Maestro
  `--include-tags 16kb`, with 001's 3-minute limit, retry and recording rules. Zero tagged flows is a
  failure (`no flows tagged 16kb`).
- **Outputs**: `artifacts/e2e/android-16kb/<flow>/…` like 001's e2e artifacts.

## Adding a flow to the 16 KB lane

Add `16kb` to the flow's `tags:` list. `tests/repo/e2e-flows.test.ts` checks that `smoke.yaml` keeps
the tag and that every tag used is one of `16kb` (and any later documented tag).
