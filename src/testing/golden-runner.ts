// The on-device golden runner (research §5.1): runs every manifest fixture through the core
// preprocessing and the TFLite adapter (and face detection at pipeline level), and writes
// golden-results.json (contracts/golden-formats.md) to the documents directory. Test-only: in
// production builds this module is replaced by src/testing-stub/golden-runner.ts.
import type { FaceCensus, FixtureManifest, GoldenLevel, GoldenPlatform, GoldenResult, GoldenResults, ModelsLock, Rect } from '@facebreak/core';
import { buildInputTensor, cropFace, decodePngToRgba, faceCensus, inputSha256, parseFixtureManifest, parseModelsLock, selectFace, topLabelsOf } from '@facebreak/core';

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

/** The dependencies used on a device: bundled assets, the TFLite and ML Kit adapters, expo-file-system. */
export async function createDeviceGoldenDeps(): Promise<Omit<GoldenRunnerDeps, 'onProgress'>> {
  // Loaded lazily so Jest tests of runGolden need none of the native modules.
  const [{ File, Paths }, Crypto, { FIXTURE_ASSETS }, { MODEL_ASSETS }, assets, tflite, detector] = await Promise.all([
    import('expo-file-system'),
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
    writeResults: async (json) => {
      const file = new File(Paths.document, RESULTS_FILE);
      if (file.exists) file.delete();
      file.create();
      await file.write(json);
    },
  };
}
