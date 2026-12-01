import type { FixtureManifest, ReferenceFile } from '@facebreak/core';
import { MODEL_NAMES } from '@facebreak/core';

import { e2eFixtureLines } from './e2e-fixtures.ts';

const fixture = (id: string, model: 'GenderModel2' | 'JawModel5'): FixtureManifest['fixtures'][number] => ({
  id,
  level: 'pipeline',
  models: [model],
  origin: { folder: 'gender', fileName: 'Female/a.jpg', license: 'bing-license-filter-unverified' },
  file: `${id}.png`,
  sha256: 'f'.repeat(64),
  width: 512,
  height: 384,
});

const reference = (model: 'GenderModel2' | 'JawModel5', outputs: { id: string; scores: Record<string, number> }[]): ReferenceFile => ({
  version: 1,
  model,
  level: 'pipeline',
  modelSha256: 'a'.repeat(64),
  recordedAt: '2026-11-30T00:00:00Z',
  recorder: 'r',
  runtimeVersion: '1',
  device: 'd',
  outputs: outputs.map((o) => ({ fixtureId: o.id, inputSha256: 'b'.repeat(64), faceFound: true, topLabels: ['A'], scores: o.scores })),
});

describe('golden:e2e-fixtures (009 FR-025)', () => {
  it('prints the fixtures with a margin above 0.02 in every set, per model', () => {
    const manifest: FixtureManifest = {
      version: 1,
      dataset: 'E:\mldata',
      selectedAt: '2026-11-30T00:00:00Z',
      approvedBy: 'tombarreras',
      privateSource: { repo: 'tombarreras/faces-ml-models', path: 'facebreak-rn-fixtures' },
      fixtures: [fixture('gender/pipeline-01', 'GenderModel2'), fixture('gender/pipeline-02', 'GenderModel2'), fixture('jaw/pipeline-01', 'JawModel5')],
    };
    const android = [
      reference('GenderModel2', [
        { id: 'gender/pipeline-01', scores: { A: 0.9, B: 0.1 } },
        { id: 'gender/pipeline-02', scores: { A: 0.51, B: 0.49 } },
      ]),
      reference('JawModel5', [{ id: 'jaw/pipeline-01', scores: { A: 0.6, B: 0.4 } }]),
    ];
    const ios = [reference('JawModel5', [{ id: 'jaw/pipeline-01', scores: { A: 0.505, B: 0.495 } }])];
    const lines = e2eFixtureLines(manifest, [android, ios]);
    expect(lines).toHaveLength(MODEL_NAMES.length);
    expect(lines).toContain('GenderModel2: gender/pipeline-01');
    expect(lines).toContain('JawModel5: none');
    expect(lines).toContain('AgeModel5: none');
  });
});
