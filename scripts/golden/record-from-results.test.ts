import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { GoldenResults, ModelsLock } from '@facebreak/core';
import { parseReferenceFile } from '@facebreak/core';

import { writeGoldenInputs } from '../test-support/golden-files.ts';
import { recordFromResults, RESULTS_RECORDER } from './record-from-results.ts';

describe('golden:record-ios', () => {
  let root: string;
  let lock: ModelsLock;
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'facebreak-record-ios-'));
    lock = writeGoldenInputs(root).lock;
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  function results(overrides: Partial<GoldenResults> = {}): GoldenResults {
    const model = lock.models[0];
    if (!model) throw new Error('no models');
    const labels = model.labels;
    const scores = Object.fromEntries(labels.map((l, i) => [l, i === 0 ? 0.6015625 : 0.3984375 / (labels.length - 1)]));
    return {
      version: 1,
      platform: 'ios',
      appVariant: 'test',
      runtime: 'react-native-fast-tflite 3.0.1',
      startedAt: '2026-11-29T16:11:22.138Z',
      finishedAt: '2026-11-29T16:13:16.345Z',
      error: null,
      results: [
        { fixtureId: 'x/model-01', model: model.name, level: 'model', modelSha256: model.sha256, inputSha256: 'a'.repeat(64), faceFound: true, topLabels: [labels[0] ?? ''], scores, durationMs: 1 },
        { fixtureId: 'x/pipeline-01', model: model.name, level: 'pipeline', modelSha256: model.sha256, inputSha256: 'b'.repeat(64), faceFound: true, faceCount: 2, faceAreas: [30000, 12000], topLabels: [labels[0] ?? ''], scores, durationMs: 1 },
      ],
      ...overrides,
    };
  }

  it('writes the pipeline results, rounded and in label order, to golden/references/ios/pipeline/', () => {
    const name = lock.models[0]?.name ?? '';
    const written = recordFromResults(root, JSON.stringify(results()), 'iPhone 17 Pro (iOS 26.5)');
    expect(written.map((r) => [r.model, r.level])).toEqual([[name, 'pipeline']]);
    const path = join(root, 'golden', 'references', 'ios', 'pipeline', `${name}.json`);
    const reference = parseReferenceFile(JSON.parse(readFileSync(path, 'utf8')), lock.models[0]?.labels);
    expect(reference).toMatchObject({ recorder: RESULTS_RECORDER, runtimeVersion: 'react-native-fast-tflite 3.0.1', device: 'iPhone 17 Pro (iOS 26.5)', recordedAt: '2026-11-29T16:13:16.345Z' });
    expect(reference.outputs[0]?.scores[lock.models[0]?.labels[0] ?? '']).toBe(0.601563);
    // 009: the census is copied unchanged.
    expect(reference.outputs[0]).toMatchObject({ faceCount: 2, faceAreas: [30000, 12000] });
    expect(existsSync(join(root, 'golden', 'references', 'ios', 'model'))).toBe(false);
    expect(existsSync(join(root, 'golden', 'references', 'pipeline'))).toBe(false);
  });

  it('refuses results from a run that failed, from Android, or from other models', () => {
    expect(() => recordFromResults(root, JSON.stringify(results({ error: 'model X failed to load' })), 'd')).toThrow(/reported an error/);
    expect(() => recordFromResults(root, JSON.stringify(results({ platform: 'android' })), 'd')).toThrow(/expected iOS results/);
    const stale = results();
    const changed = { ...stale, results: stale.results.map((r) => ({ ...r, modelSha256: 'c'.repeat(64) })) };
    expect(() => recordFromResults(root, JSON.stringify(changed), 'd')).toThrow(/the lock has/);
  });
});
