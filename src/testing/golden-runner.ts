// The on-device golden runner (research §5.1): runs every manifest fixture through the core
// preprocessing and the TFLite adapter (and face detection at pipeline level), and writes
// golden-results.json (contracts/golden-formats.md) to the documents directory. Test-only: in
// production builds this module is replaced by src/testing-stub/golden-runner.ts.
import type {
  FaceCensus,
  FixtureManifest,
  GoldenLevel,
  GoldenPlatform,
  GoldenResult,
  GoldenResults,
  ModelsLock,
  Rect,
  ShareReferenceEntry,
  ShareReferenceResults,
  ShareSnapshot,
  StillOrientationEntry,
  StillOrientationResults,
} from '@facebreak/core';
import {
  buildInputTensor,
  bytesToHex,
  cropFace,
  decodePngToRgba,
  faceCensus,
  inputSha256,
  parseFixtureManifest,
  parseModelsLock,
  selectFace,
  STILL_FILL,
  STILL_ORIENTATION_FIXTURES,
  SHARE_CACHE_DIR,
  SHARE_REFERENCE_CASES,
  bytesToBase64,
  jpegMetadata,
  liveReferenceSnapshot,
  stillReferenceSnapshot,
  topLabelsOf,
  WORKING_JPEG_QUALITY,
  WORKING_MAX_SIDE,
} from '@facebreak/core';

import type { ModelRunner } from '../adapters/tflite/tflite-runner';

/** Release-guard marker (scripts/verify/release-guard/surfaces.json): a runtime value, so the test bundle keeps it and the production bundle must not contain it. Do not remove or rename. */
export const GOLDEN_RUNNER_MARKER = 'FACEBREAK_GOLDEN_RUNNER';
export const RESULTS_FILE = 'golden-results.json';
export const RUNTIME = 'react-native-fast-tflite 3.0.1';
/** Prefix of golden-results.json `error` when the pipeline level could not run (research A-13). */
export const DETECTOR_UNAVAILABLE = 'detector unavailable on iOS simulator';

export interface GoldenRunOptions {
  readonly level: GoldenLevel | 'all';
  /** Limit to these models (debugging only). */
  readonly models?: readonly string[];
  readonly platform: GoldenPlatform;
  readonly appVariant: string;
}

export interface GoldenRunnerDeps {
  readonly lock: ModelsLock;
  readonly manifest: FixtureManifest;
  readonly loadModel: (name: string, labels: readonly string[]) => Promise<ModelRunner>;
  readonly modelSha256: (name: string) => Promise<string>;
  /** The fixture PNG bytes and a file URI for the face detector. */
  readonly readFixture: (fixtureId: string) => Promise<{ readonly png: Uint8Array; readonly uri: string }>;
  readonly detectFace: (uri: string, width: number, height: number) => Promise<Rect | null>;
  /** Every face in the image (009 FR-017); when present it is used instead of detectFace. */
  readonly detectFaces?: (uri: string) => Promise<Rect[]>;
  readonly writeResults: (json: string) => Promise<void>;
  readonly onProgress?: (done: number, total: number) => void;
  readonly now?: () => Date;
  readonly clock?: () => number;
}

interface Job {
  readonly fixtureId: string;
  readonly level: GoldenLevel;
  readonly model: ModelsLock['models'][number];
}

export function goldenJobs(lock: ModelsLock, manifest: FixtureManifest, options: Pick<GoldenRunOptions, 'level' | 'models'>): Job[] {
  const jobs: Job[] = [];
  for (const fixture of manifest.fixtures) {
    // Still-image fixtures belong to 004 and excluded pipeline fixtures to no golden test (009 FR-015, FR-030).
    if (fixture.level === 'still' || fixture.pipelineExcluded !== undefined) continue;
    const level: GoldenLevel = fixture.level;
    if (options.level !== 'all' && level !== options.level) continue;
    for (const name of fixture.models) {
      if (options.models && !options.models.includes(name)) continue;
      const model = lock.models.find((m) => m.name === name);
      if (model) jobs.push({ fixtureId: fixture.id, level, model });
    }
  }
  return jobs;
}

/** Runs the golden fixtures and writes golden-results.json; a failure is written as `error`. */
export async function runGolden(options: GoldenRunOptions, deps: GoldenRunnerDeps): Promise<GoldenResults> {
  const now = deps.now ?? (() => new Date());
  const clock = deps.clock ?? (() => Date.now());
  const startedAt = now().toISOString();
  const jobs = goldenJobs(deps.lock, deps.manifest, options);
  const results: GoldenResult[] = [];
  let error: string | null = null;
  let detectorUnavailable: string | null = null;
  const runners = new Map<string, { runner: ModelRunner; sha256: string }>();
  deps.onProgress?.(0, jobs.length);
  try {
    for (const [index, job] of jobs.entries()) {
      let entry = runners.get(job.model.name);
      if (!entry) {
        try {
          entry = { runner: await deps.loadModel(job.model.name, job.model.labels), sha256: await deps.modelSha256(job.model.name) };
        } catch (e) {
          throw new Error(`model ${job.model.name} failed to load: ${e instanceof Error ? e.message : String(e)}`);
        }
        runners.set(job.model.name, entry);
      }
      const started = clock();
      const { png, uri } = await deps.readFixture(job.fixtureId);
      const image = decodePngToRgba(png);
      let input = image;
      let faceFound = true;
      let census: FaceCensus | undefined;
      if (job.level === 'pipeline') {
        if (detectorUnavailable !== null) continue;
        let face: Rect | null;
        try {
          // 009 FR-017: record the census from every face found. 002 FR-041: classify the face the
          // live screen would pick (selectFace), in both branches.
          if (deps.detectFaces) {
            const faces = await deps.detectFaces(uri);
            face = selectFace(faces, image.width, image.height);
            census = faceCensus(faces);
          } else {
            const single = await deps.detectFace(uri, image.width, image.height);
            const faces = single ? [single] : [];
            face = selectFace(faces, image.width, image.height);
            census = faceCensus(faces);
          }
        } catch (e) {
          // Research A-13: ML Kit may be unavailable on the iOS simulator. The pipeline level is
          // then reported as not run, never as passed; the model level still runs.
          if (options.platform !== 'ios') throw e;
          detectorUnavailable = e instanceof Error ? e.message : String(e);
          continue;
        }
        if (face) input = cropFace(image, face, job.model.cropMode);
        else faceFound = false;
      }
      const base = { fixtureId: job.fixtureId, model: job.model.name, level: job.level, modelSha256: entry.sha256 };
      const censusFields = census ? { faceCount: census.faceCount, faceAreas: [...census.faceAreas] } : {};
      if (!faceFound) {
        results.push({ ...base, inputSha256: null, faceFound: false, ...censusFields, topLabels: [], scores: {}, durationMs: clock() - started });
      } else {
        const tensor = buildInputTensor(input);
        const scores = await entry.runner.run(tensor);
        results.push({
          ...base,
          inputSha256: inputSha256(tensor),
          faceFound: true,
          ...censusFields,
          topLabels: topLabelsOf(scores),
          scores,
          durationMs: clock() - started,
        });
      }
      deps.onProgress?.(index + 1, jobs.length);
    }
  } catch (e) {
    error = e instanceof Error ? e.message : String(e);
  }
  if (error === null && detectorUnavailable !== null) error = `${DETECTOR_UNAVAILABLE}: ${detectorUnavailable}`;
  const output: GoldenResults = {
    version: 1,
    platform: options.platform,
    appVariant: options.appVariant,
    runtime: RUNTIME,
    startedAt,
    finishedAt: now().toISOString(),
    error,
    results,
  };
  await deps.writeResults(`${JSON.stringify(output, null, 2)}\n`);
  return output;
}

/** What the still-orientation step (004 SC-005 device part) needs: the still-image module and files. */
export interface StillOrientationDeps {
  /** A file URI of the bundled fixture image. */
  readonly fixtureUri: (fixtureId: string) => Promise<string>;
  /** Where the working copy of a fixture is written. */
  readonly workPath: (fixtureId: string) => string;
  readonly prepareImage: (sourceUri: string, destPath: string, options: { maxSide: number; fill: string; quality: number }) => Promise<{ width: number; height: number }>;
  readonly openImage: (path: string) => Promise<number>;
  readonly renderViewport: (
    handle: number,
    plan: { frameWidth: number; frameHeight: number; source: { left: number; top: number; right: number; bottom: number } | null; dest: { left: number; top: number; right: number; bottom: number } | null },
    fill: string,
  ) => Promise<Uint8Array>;
  readonly closeImage: (handle: number) => Promise<void>;
  readonly deleteFile: (path: string) => void;
  readonly writeResults: (json: string) => Promise<void>;
  readonly onProgress?: (done: number, total: number) => void;
  readonly now?: () => Date;
}

/**
 * 004 SC-005, device part (golden-device still mode): prepares still/exif-1 … exif-8 exactly as the still
 * screen does and writes each working copy's upright pixels, rendered 1:1, to golden-results.json.
 */
export async function runStillOrientation(options: Pick<GoldenRunOptions, 'platform' | 'appVariant'>, deps: StillOrientationDeps): Promise<StillOrientationResults> {
  const now = deps.now ?? (() => new Date());
  const startedAt = now().toISOString();
  const results: StillOrientationEntry[] = [];
  let error: string | null = null;
  deps.onProgress?.(0, STILL_ORIENTATION_FIXTURES.length);
  try {
    for (const [index, fixtureId] of STILL_ORIENTATION_FIXTURES.entries()) {
      const path = deps.workPath(fixtureId);
      const { width, height } = await deps.prepareImage(await deps.fixtureUri(fixtureId), path, { maxSide: WORKING_MAX_SIDE, fill: STILL_FILL, quality: WORKING_JPEG_QUALITY });
      const handle = await deps.openImage(path);
      try {
        const whole = { left: 0, top: 0, right: width, bottom: height };
        const rgba = await deps.renderViewport(handle, { frameWidth: width, frameHeight: height, source: whole, dest: whole }, STILL_FILL);
        results.push({ fixtureId, width, height, rgbaHex: bytesToHex(rgba) });
      } finally {
        await deps.closeImage(handle);
        deps.deleteFile(path);
      }
      deps.onProgress?.(index + 1, STILL_ORIENTATION_FIXTURES.length);
    }
  } catch (e) {
    error = e instanceof Error ? e.message : String(e);
  }
  const output: StillOrientationResults = {
    version: 1,
    kind: 'still-orientation',
    platform: options.platform,
    appVariant: options.appVariant,
    startedAt,
    finishedAt: now().toISOString(),
    error,
    results,
  };
  await deps.writeResults(`${JSON.stringify(output)}\n`);
  return output;
}

// --- share reference mode (005 SC-003, FR-017; research §12; tasks T074) ----------------------------

/** What the share reference step needs: the bundled synthetic photos, 004's preparation and the share composer. */
export interface ShareReferenceDeps {
  /** A file URI of the bundled fixture image (still cases: prepared as 004's working copy). */
  readonly fixtureUri: (fixtureId: string) => Promise<string>;
  /** The bundled fixture's PNG bytes (live cases: decoded as the frame). */
  readonly fixturePng: (fixtureId: string) => Promise<Uint8Array>;
  /** Where a still case's working copy is written. */
  readonly workPath: (caseId: string) => string;
  /** Where a case's share JPEG is written: inside Paths.cache/share/, the only folder the share module writes to. */
  readonly outPath: (caseId: string) => string;
  readonly prepareImage: (sourceUri: string, destPath: string, options: { maxSide: number; fill: string; quality: number }) => Promise<{ width: number; height: number }>;
  /** The share composer's path: measure, compose in the core, draw and encode natively; resolves with the output size. */
  readonly composeShare: (snapshot: ShareSnapshot, destPath: string) => Promise<{ width: number; height: number }>;
  readonly readFile: (path: string) => Promise<Uint8Array>;
  readonly deleteFile: (path: string) => void;
  readonly writeResults: (json: string) => Promise<void>;
  readonly onProgress?: (done: number, total: number) => void;
  readonly now?: () => Date;
}

/**
 * 005 golden-device share mode: composes every SHARE_REFERENCE_CASES case with the real share module
 * and writes each JPEG (base64) and whether it carries EXIF/XMP to golden-results.json.
 */
export async function runShareReferences(options: Pick<GoldenRunOptions, 'platform' | 'appVariant'>, deps: ShareReferenceDeps): Promise<ShareReferenceResults> {
  const now = deps.now ?? (() => new Date());
  const startedAt = now().toISOString();
  const results: ShareReferenceEntry[] = [];
  let error: string | null = null;
  deps.onProgress?.(0, SHARE_REFERENCE_CASES.length);
  try {
    for (const [index, c] of SHARE_REFERENCE_CASES.entries()) {
      const out = deps.outPath(c.id);
      const work = deps.workPath(c.id);
      try {
        let snapshot: ShareSnapshot;
        if (c.snapshot.source === 'live') {
          const rgba = decodePngToRgba(await deps.fixturePng(c.photo.fixtureId));
          snapshot = liveReferenceSnapshot(c.snapshot, { ...rgba, sequence: 0, timestampMs: 0, sourceId: c.photo.fixtureId });
        } else {
          const prepared = await deps.prepareImage(await deps.fixtureUri(c.photo.fixtureId), work, { maxSide: WORKING_MAX_SIDE, fill: STILL_FILL, quality: WORKING_JPEG_QUALITY });
          snapshot = stillReferenceSnapshot(c.snapshot, { path: work, width: prepared.width, height: prepared.height });
        }
        const size = await deps.composeShare(snapshot, out);
        const jpeg = await deps.readFile(out);
        const meta = jpegMetadata(jpeg);
        results.push({ caseId: c.id, width: size.width, height: size.height, jpegBase64: bytesToBase64(jpeg), exif: meta.exif || meta.xmp });
      } finally {
        deps.deleteFile(out);
        deps.deleteFile(work);
      }
      deps.onProgress?.(index + 1, SHARE_REFERENCE_CASES.length);
    }
  } catch (e) {
    error = e instanceof Error ? e.message : String(e);
  }
  const output: ShareReferenceResults = {
    version: 1,
    kind: 'share-reference',
    platform: options.platform,
    appVariant: options.appVariant,
    startedAt,
    finishedAt: now().toISOString(),
    error,
    results,
  };
  await deps.writeResults(`${JSON.stringify(output)}\n`);
  return output;
}

/** The share reference dependencies on a device: bundled fixtures, modules/still-image, modules/share-image, expo-file-system. */
export async function createDeviceShareReferenceDeps(): Promise<Omit<ShareReferenceDeps, 'onProgress'>> {
  const [{ Directory, File, Paths }, { FIXTURE_ASSETS }, { bundledFileUri }, assets, still, composer] = await Promise.all([
    import('expo-file-system'),
    import('./fixtures.generated'),
    import('../adapters/assets/bundled-file'),
    import('./fixture-assets'),
    import('../../modules/still-image'),
    import('../adapters/share/share-composer'),
  ]);
  const dir = new Directory(Paths.cache, 'share-reference');
  if (!dir.exists) dir.create({ intermediates: true });
  const asset = (fixtureId: string) => {
    const id = FIXTURE_ASSETS[fixtureId]?.[0];
    if (id === undefined) throw new Error(`fixture ${fixtureId} is not bundled: run npm run fixtures:map before building`);
    return id;
  };
  return {
    fixtureUri: (fixtureId) => bundledFileUri(asset(fixtureId)),
    fixturePng: async (fixtureId) => new Uint8Array((await assets.readAssetWithUri(asset(fixtureId))).bytes),
    workPath: (caseId) => new File(dir, `${caseId}-work.jpg`).uri,
    // The share module writes only inside Paths.cache/share/ (FR-025).
    outPath: (caseId) => new File(Paths.cache, SHARE_CACHE_DIR, `reference-${caseId}.jpg`).uri,
    prepareImage: (uri, path, opts) => still.prepareImage(uri, path, opts),
    composeShare: async (snapshot, destPath) => {
      const { width, height } = await composer.composeShareFile(snapshot, destPath);
      return { width, height };
    },
    readFile: async (path) => new File(path).bytes(),
    deleteFile: (path) => {
      try {
        const file = new File(path);
        if (file.exists) file.delete();
      } catch {
        // A leftover file in the cache is harmless.
      }
    },
    writeResults: writeResultsFile,
  };
}

async function writeResultsFile(json: string): Promise<void> {
  const { File, Paths } = await import('expo-file-system');
  const file = new File(Paths.document, RESULTS_FILE);
  if (file.exists) file.delete();
  file.create();
  await file.write(json);
}

/** The still-orientation dependencies on a device: bundled still fixtures, modules/still-image, expo-file-system. */
export async function createDeviceStillOrientationDeps(): Promise<Omit<StillOrientationDeps, 'onProgress'>> {
  const [{ Directory, File, Paths }, { FIXTURE_ASSETS }, { bundledFileUri }, still] = await Promise.all([
    import('expo-file-system'),
    import('./fixtures.generated'),
    import('../adapters/assets/bundled-file'),
    import('../../modules/still-image'),
  ]);
  const dir = new Directory(Paths.cache, 'still-orientation');
  if (!dir.exists) dir.create({ intermediates: true });
  return {
    fixtureUri: async (fixtureId) => {
      const id = FIXTURE_ASSETS[fixtureId]?.[0];
      if (id === undefined) throw new Error(`fixture ${fixtureId} is not bundled: run npm run fixtures:map before building`);
      return bundledFileUri(id);
    },
    workPath: (fixtureId) => new File(dir, `${fixtureId.replace(/[^a-z0-9-]/gi, '_')}.jpg`).uri,
    prepareImage: (uri, path, opts) => still.prepareImage(uri, path, opts),
    openImage: (path) => still.openImage(path),
    renderViewport: (handle, plan, fill) => still.renderViewport(handle, plan, fill),
    closeImage: (handle) => still.closeImage(handle),
    deleteFile: (path) => {
      try {
        const file = new File(path);
        if (file.exists) file.delete();
      } catch {
        // A leftover working copy in the cache is harmless.
      }
    },
    writeResults: writeResultsFile,
  };
}

/** The dependencies used on a device: bundled assets, the TFLite and ML Kit adapters, expo-file-system. */
export async function createDeviceGoldenDeps(): Promise<Omit<GoldenRunnerDeps, 'onProgress'>> {
  // Loaded lazily so Jest tests of runGolden need none of the native modules.
  const [Crypto, { FIXTURE_ASSETS }, { MODEL_ASSETS }, assets, tflite, detector] = await Promise.all([
    import('expo-crypto'),
    import('./fixtures.generated'),
    import('./models.generated'),
    import('./fixture-assets'),
    import('../adapters/tflite/tflite-runner'),
    import('../adapters/face-detection/ml-kit-detector'),
  ]);
  const lock = parseModelsLock((await import('../../golden/models.lock.json')).default);
  const manifest = parseFixtureManifest((await import('../../golden/fixtures.manifest.json')).default);
  const modelAsset = (name: string) => {
    const id = MODEL_ASSETS[name];
    if (id === undefined) throw new Error(`${name}.tflite is not bundled: run npm run assets:fetch before building`);
    return id;
  };
  return {
    lock,
    manifest,
    loadModel: (name, labels) => tflite.loadModelRunner(name, labels, modelAsset(name)),
    modelSha256: async (name) => {
      const bytes = await assets.readAssetBytes(modelAsset(name));
      const digest = await Crypto.digest(Crypto.CryptoDigestAlgorithm.SHA256, new Uint8Array(bytes));
      return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
    },
    readFixture: async (fixtureId) => {
      const id = FIXTURE_ASSETS[fixtureId]?.[0];
      if (id === undefined) throw new Error(`fixture ${fixtureId} is not bundled: run npm run assets:fetch before building`);
      const { bytes, uri } = await assets.readAssetWithUri(id);
      return { png: bytes, uri };
    },
    detectFace: (uri, width, height) => detector.detectSelectedFace(uri, width, height),
    detectFaces: (uri) => detector.detectFaces(uri),
    writeResults: writeResultsFile,
  };
}
