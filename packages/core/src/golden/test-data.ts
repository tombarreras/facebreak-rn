// Builders for golden test data (used only by the golden *.test.ts files).
import type { ModelName } from '../models/model-names.ts';
import { CROP_MODES, isPremium, MODEL_NAMES, MODEL_SLUGS } from '../models/model-names.ts';
import type { Fixture, FixtureManifest, GoldenResult, ModelsLock, ReferenceFile, ReferenceOutput } from './schemas.ts';

export const hex = (seed: string, length = 64) => seed.repeat(Math.ceil(length / seed.length)).slice(0, length);

export function lock(): ModelsLock {
  return {
    version: 1,
    source: { repo: 'tombarreras/faces-ml-models', commit: hex('a', 40) },
    models: MODEL_NAMES.map((name, i) => ({
      name,
      fileName: `${name}.tflite`,
      sha256: hex(i.toString(16)),
      sizeBytes: 4_000_000 + i,
      cropMode: CROP_MODES[name],
      premium: isPremium(name),
      labels: ['A', 'B', 'C'],
    })),
  };
}

export function fixture(model: ModelName, n: number, level: 'model' | 'pipeline' = 'model'): Fixture {
  const id = `${MODEL_SLUGS[model]}/${level}-${String(n).padStart(2, '0')}`;
  return {
    id,
    level,
    models: [model],
    origin: { folder: `${MODEL_SLUGS[model]}_cropped_test`, fileName: `img${n}.jpg`, license: 'bing-license-filter-unverified' },
    file: `${id}.png`,
    sha256: hex('f'),
    width: 360,
    height: 360,
  };
}

export function manifest(perModel = 5): FixtureManifest {
  const fixtures = MODEL_NAMES.flatMap((m) => Array.from({ length: perModel }, (_, i) => fixture(m, i + 1))).sort((a, b) =>
    a.id < b.id ? -1 : 1,
  );
  return {
    version: 1,
    dataset: 'E:\\mldata',
    selectedAt: '2026-11-25T00:00:00Z',
    approvedBy: null,
    privateSource: { repo: 'tombarreras/faces-ml-models', path: 'facebreak-rn-fixtures' },
    fixtures,
  };
}

export function output(fixtureId: string, scores: Record<string, number> = { A: 0.1, B: 0.7, C: 0.2 }): ReferenceOutput {
  const max = Math.max(...Object.values(scores));
  return {
    fixtureId,
    inputSha256: hex('b'),
    faceFound: true,
    topLabels: Object.keys(scores).filter((k) => scores[k] === max),
    scores,
  };
}

export function reference(model: ModelName, outputs: ReferenceOutput[], level: 'model' | 'pipeline' = 'model'): ReferenceFile {
  const sha = lock().models.find((m) => m.name === model)?.sha256 ?? hex('0');
  return {
    version: 1,
    model,
    level,
    modelSha256: sha,
    recordedAt: '2026-11-25T00:00:00Z',
    recorder: 'tools/golden-recorder/GoldenReferenceRecorderTest.kt',
    runtimeVersion: '2.7.0',
    device: 'emulator',
    outputs,
  };
}

export function resultFor(ref: ReferenceFile, out: ReferenceOutput, overrides: Partial<GoldenResult> = {}): GoldenResult {
  return {
    fixtureId: out.fixtureId,
    model: ref.model,
    level: ref.level,
    modelSha256: ref.modelSha256,
    inputSha256: out.inputSha256,
    faceFound: out.faceFound,
    topLabels: [...out.topLabels],
    scores: { ...out.scores },
    durationMs: 14,
    ...overrides,
  };
}
