# Data Model: Foundation amendments (009)

Entities added to or extended from 001's [data-model.md](../001-test-ci-foundation/data-model.md).
Formats are in [contracts/](contracts/); decisions in [research.md](research.md).

## Native library report (new)

One per `native-16kb` run, written to `artifacts/verify/native-16kb/report.json` (and `report.md`).

| Field | Type | Rule |
|-------|------|------|
| `package` | string | Path of the APK or AAB inspected (repo-relative) |
| `packages` | string[] | Every package inspected (test APK, plus a local release package when present) |
| `abis` | string[] | ABIs found in the package(s), sorted |
| `libraries[]` | NativeLibrary | One per `.so` per ABI per source |
| `verdict` | `pass` \| `fail` | `fail` if any library fails, or if no library was found at all |

**NativeLibrary**

| Field | Type | Rule |
|-------|------|------|
| `name` | string | File name, e.g. `libtensorflowlite_jni.so` |
| `abi` | `arm64-v8a` \| `armeabi-v7a` \| `x86` \| `x86_64` | From the path |
| `source` | `apk` \| `aab` \| `aar` | Where it was read |
| `origin` | string | Dependency `group:name:version`, npm package, or `built from source` |
| `minAlign` | integer | Smallest `p_align` over `PT_LOAD` segments |
| `storage` | `stored` \| `deflated` \| `n/a` | ZIP method in the APK/AAB (`n/a` inside AARs) |
| `offsetAligned` | boolean \| null | Data offset % 16384 == 0 (null inside AARs) |
| `verdict` | `pass` \| `fail` \| `not-applicable` | Fail if `minAlign < 16384`, or (APK/AAB) `storage = deflated` or `offsetAligned = false`, or the ELF cannot be parsed. On a 32-bit ABI (`armeabi-v7a`, `x86`) a missed 16 KB rule is `not-applicable`, not `fail` (16 KB pages are 64-bit only, research A-34); an unparsable ELF still fails |
| `problem` | string? | Human text, e.g. `segment alignment 4096 < 16384` |

Validation: an empty package (no `.so` at all) is `fail` with reason `no native libraries found`.
32-bit and 64-bit ELF are both parsed; only `PT_LOAD` (type 1) segments count.

## Test-only surface (new)

Registry `scripts/verify/release-guard/surfaces.json`: `{ "version": 1, "surfaces": [Surface] }`,
sorted by `name`.

| Field | Type | Rule |
|-------|------|------|
| `name` | string | Unique, kebab-case, e.g. `fake-frame-source` |
| `spec` | string | Owning spec folder, e.g. `001-test-ci-foundation` |
| `requirement` | string | e.g. `FR-006` |
| `kind` | `code` \| `data` | `data` for pseudo-locales and other string tables |
| `markers` | string[] | ≥ 1; each unique across the registry; matches `^FACEBREAK_[A-Z0-9_]{6,}$`; each must occur in the source of at least one of the entry's modules |
| `modules` | string[] | ≥ 1 paths relative to `src/testing/`; a path ending in `/` covers a folder |
| `native` | boolean? | True when the surface includes native code; adds the release-package scan |

Rules (checked by the core `registry.ts` and the release guard):
- every non-test source module under `src/testing/` (`.ts`, `.tsx`, `.json`, generated maps included;
  `*.test.ts(x)` excluded) is covered by exactly one entry (FR-009);
- every entry's modules exist (stale entry fails, edge case);
- every marker is found in the test-variant export of both platforms (FR-010);
- no marker is found in the production export of either platform (FR-008).

Initial entries (A-6):

| name | spec / req | markers | modules |
|------|-----------|---------|---------|
| `fake-frame-source` | 001 / FR-006 | `FACEBREAK_FAKE_FRAME_SOURCE` | `fake-frame-source.ts`, `fixture-assets.ts` |
| `golden-runner` | 001 / FR-010 | `FACEBREAK_GOLDEN_RUNNER` | `golden-runner.ts` |
| `test-asset-maps` | 001 / FR-006 | `FACEBREAK_TEST_ASSET_MAP` | `fixtures.generated.ts`, `models.generated.ts` |

## Fixture (extended from 001)

`golden/fixtures.manifest.json` stays `version: 1`; all additions are optional fields or a new level,
so 001's readers keep working until updated.

| Field | Change | Rule |
|-------|--------|------|
| `level` | + `still` | `still` fixtures: id `still/<name>`, `models` may be empty, no 512-px limit, ignored by golden runner and comparator (FR-030) |
| `id` | pattern extended | `<slug>/(model\|pipeline)-NN` or `still/<kebab-name>` |
| `approvedBy` | + optional per fixture | Overrides the manifest-level `approvedBy`; 009's fixtures use `claude (delegated by tombarreras)`. A fixture whose effective approver is null fails preflight |
| `pipelineExcluded` | + optional `{ reason: string }` | Pipeline only. Excluded from pipeline golden and from minimums; reason non-empty |
| `property` | + required for `still` | One of `{ orientation: 1..8 }`, `{ minPixels: n }`, `{ alpha: true }`, `{ undecodable: true }`, `{ faces: n }` |
| `purpose` | + required for `still` | Free text, e.g. `004: EXIF orientation 6 is shown upright` |
| `sharesFileWith` | + optional (still only) | Id of a pipeline fixture whose private file it reuses (A-15) |

Derived (never stored, A-17):
- **topLabelMargin(output)** = top score − runner-up score (0 when tied).
- **e2eSuitable(fixture)** = pipeline, not excluded, and margin > 0.02 in every reference set that has
  the fixture, for every model it covers.

Synthetic list `fixtures/synthetic/synthetic.json` entries gain optional `property` and `purpose` with
the same shapes, for the committed still images (no-face reuses `synthetic/checkerboard`).

## Fixture face census (new)

Stored on each pipeline-level output in reference files and in `golden-results.json` results.

| Field | Type | Rule |
|-------|------|------|
| `faceCount` | integer ≥ 0 | Faces ML Kit found on that platform |
| `faceAreas` | integer[] (0 to 2) | Largest two bounding-box areas in pixels, descending |

Rules: `faceFound == (faceCount > 0)`; `faceAreas.length == min(faceCount, 2)`.
- **near-tie** if `faceAreas.length == 2` and `faceAreas[1] >= 0.95 * faceAreas[0]`.
- **clear multi-face** if `faceAreas.length == 2` and `faceAreas[0] >= 1.2 * faceAreas[1]`.
- A fixture that is a near-tie in any reference set must have `pipelineExcluded` (FR-015).
- At least one non-excluded pipeline fixture is clear multi-face in every set (FR-016).
- Model-level outputs carry no census.

## Pipeline minimum (new, core constant)

`MIN_PIPELINE_FIXTURES: Record<ModelName, number>` (A-12). Count = non-excluded pipeline fixtures that
list the model. A unit test pins the table; lowering a value fails it.

## Delegated review record (research.md)

One entry per reviewed item under "Delegated reviews": item (fixture id), origin (folder/file), licence
field, reason chosen, checks done, decision, date. The manifest's per-fixture `approvedBy` points back to
it.

## Build cache (CI)

| Cache | Path | Key | Restore fallback | Saved by |
|-------|------|-----|------------------|----------|
| Gradle | `~/.gradle/caches`, `~/.gradle/wrapper` | `gradle-Linux-<hash(lock, app.config)>` | `gradle-Linux-` | main, when no exact hit, pass or fail |
| Android ccache | `$RUNNER_TEMP/ccache` | `ccache-Linux-<hash(lock, app.config)>` | `ccache-Linux-` | main, when no exact hit, pass or fail |
| iOS ccache | `$RUNNER_TEMP/ccache` | `ios-ccache-<xcode>-<arch>-<hash(lock, app.config)>` | none (exact only) | main warm run, on miss |
| CocoaPods downloads | `~/Library/Caches/CocoaPods` | `ios-pods-<xcode>-<hash(lock, app.config)>` | none | main warm run, on miss |
| npm (setup-node) | npm cache | setup-node's own | setup-node's own | unchanged |

State: a pull request run only restores. Main's prune step keeps one cache per prefix (the current key)
and deletes non-main caches. Budget: total ≤ 8 GB (SC-006).
