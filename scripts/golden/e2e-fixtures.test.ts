import type { FixtureManifest, ReferenceFile } from '@facebreak/core';
import { MODEL_NAMES } from '@facebreak/core';

import { resolve } from 'node:path';

import { e2eFixtureLines, PRESET_REFERENCE_VIEW, presetText, SECOND_FACE_VIEW_FRACTION, secondFacePreset, TWO_FACES_SECOND_FACE_CENTRE, viewPointOf } from './e2e-fixtures.ts';
import { readGoldenFiles } from '../verify/checks/golden-inputs.ts';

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

describe('golden:e2e-fixtures second-face preset (004 T023, still-zoom.yaml)', () => {
  const inputs = readGoldenFiles(resolve(__dirname, '..', '..'));
  const sets = Object.values(inputs.referenceSets).filter((s): s is ReferenceFile[] => s !== undefined);
  const still = inputs.manifest.fixtures.find((f) => f.id === 'still/two-faces');

  it('centres the second face of still/two-faces in the 360 x 640 pt reference view', () => {
    expect(still).toBeDefined();
    if (!still) return;
    const image = { width: still.width, height: still.height };
    const vp = secondFacePreset(inputs.manifest, sets);
    const centre = viewPointOf(image, PRESET_REFERENCE_VIEW, vp, TWO_FACES_SECOND_FACE_CENTRE);
    expect(Math.abs(centre.x - PRESET_REFERENCE_VIEW.width / 2)).toBeLessThan(1);
    expect(Math.abs(centre.y - PRESET_REFERENCE_VIEW.height / 2)).toBeLessThan(1);
    // Zoomed in, with the second face about 70 % of the view's width (from the census's area).
    expect(vp.zoom).toBeGreaterThan(1);
    const pipeline = inputs.manifest.fixtures.find((f) => f.id === still.sharesFileWith);
    const output = sets[0]?.flatMap((r) => r.outputs).find((o) => o.fixtureId === pipeline?.id && o.faceAreas);
    expect(output?.faceAreas).toHaveLength(2);
    const side = Math.sqrt(output?.faceAreas?.[1] ?? 0) * (still.width / (pipeline?.width ?? 1));
    const shown = side * ((viewPointOf(image, PRESET_REFERENCE_VIEW, vp, { x: 1, y: 0 }).x - viewPointOf(image, PRESET_REFERENCE_VIEW, vp, { x: 0, y: 0 }).x));
    expect(shown / PRESET_REFERENCE_VIEW.width).toBeGreaterThan(SECOND_FACE_VIEW_FRACTION * 0.8);
    expect(shown / PRESET_REFERENCE_VIEW.width).toBeLessThan(SECOND_FACE_VIEW_FRACTION * 1.25);
    expect(presetText(vp)).toMatch(/^\d+(\.\d+)?,-?\d+(\.\d+)?,-?\d+(\.\d+)?$/);
  });

  it('fails when the census has no second face', () => {
    const oneFace = sets.map((set) => set.map((r) => ({ ...r, outputs: r.outputs.map((o) => ({ ...o, faceAreas: o.faceAreas?.slice(0, 1) })) })));
    expect(() => secondFacePreset(inputs.manifest, oneFace)).toThrow(/no second face/);
  });
});
