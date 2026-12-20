# Contract: licence list generation and attribution check

## Core (`packages/core/src/licenses/`: `schema.ts`, `merge.ts`, `attributions.ts`, tests)

```ts
export interface NpmPackageInput { name: string; version: string; licenseField: string | null; licenseFileText: string | null; homepage: string | null }
export interface MavenInput { group: string; artifact: string; version: string; pomLicenses: { name: string | null; url: string | null }[] }
export interface PodInput { name: string; version: string; licenseType: string | null; text: string | null }
export interface KnownLicences { spdxTexts: Record<string, string>; byUrl: Record<string, { licence: string; text: string }>; byName: Record<string, string /* SPDX */> }

export class LicenceError extends Error { readonly components: string[] }   // names every offender (FR-053)

export function npmEntries(inputs: NpmPackageInput[], known: KnownLicences): LicenceEntry[];
export function mavenEntries(inputs: MavenInput[], known: KnownLicences): LicenceEntry[];
export function podEntries(inputs: PodInput[], known: KnownLicences): LicenceEntry[];
export function attributionEntries(records: AttributionRecord[]): LicenceEntry[];
/** FR-051, FR-053: every asset file and model matches exactly one record; every record matches something. */
export function checkAttributionCoverage(records: AttributionRecord[], assetFiles: string[], modelNames: string[]): { missing: string[]; ambiguous: string[]; unused: string[] };
export function buildLicenceList(platform: LicenceList['platform'], parts: LicenceEntry[][], generatedFrom: string[]): LicenceList; // throws LicenceError
```

Licence resolution order: npm `license` field (SPDX expression kept as written; `SEE LICENSE IN` →
the file) and the package's own `LICENSE*`/`LICENCE*`/`COPYING*` file text; else the SPDX text for a
single identifier; Maven POM licence by URL, then by name to SPDX; pods' acknowledgement text.
Missing licence or text → `LicenceError` listing every offender.

Jest cases: an MIT package with a file; a package with only `"license": "Apache-2.0"`; an
`(MIT OR Apache-2.0)` expression; `UNLICENSED`/missing field and no file → error naming it (SC-006's
deliberately unlicensed dependency); an AndroidX POM with the Apache URL; an ML Kit POM mapped by URL;
an unknown POM licence → error; a pod with empty text → error; dedupe and ordering; attribution
coverage with a missing file, an overlapping glob and an unused record.

## Script (`scripts/licenses/generate.ts`, Node 24, `.ts` run directly like the other scripts)

```
node scripts/licenses/generate.ts --platform js-only
node scripts/licenses/generate.ts --platform android --maven-report <android/app/build/facebreak/maven-deps.json>
node scripts/licenses/generate.ts --platform ios --pods-acknowledgements <plist> --podfile-lock <ios/Podfile.lock>
```

Inputs: root `package-lock.json` (`packages` entries without `dev: true`, skipping `packages/*` and
`modules/*` first-party paths and links), `node_modules/<name>/package.json` + licence files,
`scripts/licenses/known-licenses.json`, `scripts/licenses/texts/*.txt`, `assets/attributions.json`,
`golden/models.lock.json`, the file list under `assets/`. Output:
`src/licenses/licenses.generated.json` (gitignored). Exit 1 with every offending name on stderr.
`npm run licenses:generate` = js-only; `prepare` also runs it.

## Native hooks (`plugins/with-license-report.ts`, registered in `app.config.ts` for every variant)

- **Android**: copies `scripts/licenses/android-licenses.gradle` into the prebuild and applies it
  from `android/app/build.gradle`. Task `facebreakLicenseReport`: resolves `releaseRuntimeClasspath`
  external module components, fetches their POMs through an `ArtifactResolutionQuery`
  (`MavenModule`/`MavenPomArtifact`), writes `build/facebreak/maven-deps.json`, then runs the Node
  generator for `android`. `preBuild` and every `createBundle*JsAndAssets` task depend on it.
  Local Expo modules and React Native project dependencies that are npm packages are skipped (they are
  already in the npm part).
- **iOS**: adds a shell build phase "Generate licence list" before "Bundle React Native code and
  images" that runs the generator for `ios` with
  `Pods/Target Support Files/Pods-<target>/Pods-<target>-acknowledgements.plist` and `Podfile.lock`.
- A generator failure fails the native build (FR-053, US5 AC2). `app-config` Jest tests check the
  plugin output (Gradle apply line, task dependencies, build phase order).

## Built-app assertion

The release guard scans an `expo export` bundle, which has no native build and therefore only the
`js-only` list, so it is not the place for this rule. Instead `scripts/licenses/assert-bundled.ts
<apk|app-dir> <platform>` extracts the JS bundle from the built Android APK (`assets/index.android.bundle`)
or iOS app (`main.jsbundle`) and fails unless the embedded list has `platform` equal to the build's
platform and at least one entry with that `source`. The `build-android` and `build-ios` verify checks
call it after a successful build (Jest cases with a fixture bundle string).

## Verify check

`scripts/verify/checks/licenses.ts` (fast, no build, in `verify:fast` and CI `static`): runs the
generator in `js-only` mode and the attribution coverage; registered in `checks/index.ts` and
`check-ids.ts` with a Jest test.

## Bundled credits

`assets/attributions.json` records (data-model.md § AttributionRecord): Flaticon "Crown" (Freepik),
Flaticon "Face id" (inipagistudio), each with credit text "<Title> icons created by <Author> -
Flaticon" and the Flaticon link (FR-052), and the FaceBreak models (A-21).
