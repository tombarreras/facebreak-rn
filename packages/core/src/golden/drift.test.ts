import { describe, expect, it } from '@jest/globals';

import { driftLine, driftSummary, referenceDrift } from './drift.ts';
import type { ReferenceFile, ReferenceOutput } from './schemas.ts';

const out = (fixtureId: string, scores: Record<string, number>, extra: Partial<ReferenceOutput> = {}): ReferenceOutput => {
  const max = Math.max(...Object.values(scores));
  return {
    fixtureId,
    inputSha256: 'a'.repeat(64),
    faceFound: true,
    topLabels: Object.keys(scores).filter((k) => scores[k] === max),
    scores,
    ...extra,
  };
};

const ref = (outputs: ReferenceOutput[]): ReferenceFile => ({
  version: 1,
  model: 'GenderModel2',
  level: 'pipeline',
  modelSha256: 'b'.repeat(64),
  recordedAt: '2026-12-01T00:00:00Z',
  recorder: 'r',
  runtimeVersion: '1',
  device: 'd',
  outputs,
});

const FILE = 'golden/references/pipeline/GenderModel2.json';

describe('referenceDrift (010 R-2)', () => {
  it('lists nothing for identical files', () => {
    const r = ref([out('gender/pipeline-01', { Female: 0.9, Male: 0.1 })]);
    expect(referenceDrift(r, r, 0.02, FILE)).toEqual([]);
  });

  it('lists a score only when it moves by more than the tolerance; exactly 0.02 is not drift', () => {
    const before = ref([out('gender/pipeline-01', { Female: 0.7, Male: 0.3 })]);
    const exact = ref([out('gender/pipeline-01', { Female: 0.72, Male: 0.28 })]);
    expect(referenceDrift(before, exact, 0.02, FILE)).toEqual([]);
    const moved = ref([out('gender/pipeline-01', { Female: 0.75, Male: 0.25 })]);
    expect(referenceDrift(before, moved, 0.02, FILE)).toEqual([
      { file: FILE, fixtureId: 'gender/pipeline-01', model: 'GenderModel2', kind: 'score', label: 'Female', before: 0.7, after: 0.75, delta: 0.05 },
      { file: FILE, fixtureId: 'gender/pipeline-01', model: 'GenderModel2', kind: 'score', label: 'Male', before: 0.3, after: 0.25, delta: -0.05 },
    ]);
  });

  it('honours a different tolerance', () => {
    const before = ref([out('gender/pipeline-01', { Female: 0.7, Male: 0.3 })]);
    const moved = ref([out('gender/pipeline-01', { Female: 0.75, Male: 0.25 })]);
    expect(referenceDrift(before, moved, 0.1, FILE)).toEqual([]);
  });

  it('lists a top-label change, a face-found flip and an input-hash change', () => {
    const before = ref([out('gender/pipeline-01', { Female: 0.51, Male: 0.49 })]);
    const after = ref([
      { fixtureId: 'gender/pipeline-01', inputSha256: null, faceFound: false, topLabels: [], scores: {} },
    ]);
    const kinds = referenceDrift(before, after, 0.02, FILE).map((e) => [e.kind, e.label, e.before, e.after]);
    expect(kinds).toEqual([
      ['input-hash', undefined, 'a'.repeat(64), null],
      ['face-found', undefined, true, false],
      ['top-label', undefined, 'Female', ''],
      ['score', 'Female', 0.51, null],
      ['score', 'Male', 0.49, null],
    ]);
  });

  it('lists a top-label change without a score beyond tolerance', () => {
    const before = ref([out('gender/pipeline-01', { Female: 0.505, Male: 0.495 })]);
    const after = ref([out('gender/pipeline-01', { Female: 0.495, Male: 0.505 })]);
    expect(referenceDrift(before, after, 0.02, FILE)).toEqual([
      { file: FILE, fixtureId: 'gender/pipeline-01', model: 'GenderModel2', kind: 'top-label', before: 'Female', after: 'Male' },
    ]);
  });

  it('lists added and removed outputs, and treats a new or removed file the same way', () => {
    const before = ref([out('gender/pipeline-01', { Female: 0.9, Male: 0.1 })]);
    const after = ref([out('gender/pipeline-02', { Female: 0.2, Male: 0.8 })]);
    expect(referenceDrift(before, after, 0.02, FILE)).toEqual([
      { file: FILE, fixtureId: 'gender/pipeline-01', model: 'GenderModel2', kind: 'removed', before: 'Female', after: null },
      { file: FILE, fixtureId: 'gender/pipeline-02', model: 'GenderModel2', kind: 'added', before: null, after: 'Male' },
    ]);
    expect(referenceDrift(null, after, 0.02, FILE).map((e) => e.kind)).toEqual(['added']);
    expect(referenceDrift(before, null, 0.02, FILE).map((e) => e.kind)).toEqual(['removed']);
    expect(referenceDrift(null, null)).toEqual([]);
  });

  it('does not list census fields that appear for the first time', () => {
    const before = ref([out('gender/pipeline-01', { Female: 0.9, Male: 0.1 })]);
    const after = ref([out('gender/pipeline-01', { Female: 0.9, Male: 0.1 }, { faceCount: 1, faceAreas: [1000] })]);
    expect(referenceDrift(before, after, 0.02, FILE)).toEqual([]);
  });

  it('lists a census that changes between two census-bearing files', () => {
    const before = ref([out('gender/pipeline-01', { Female: 0.9, Male: 0.1 }, { faceCount: 1, faceAreas: [1000] })]);
    const after = ref([out('gender/pipeline-01', { Female: 0.9, Male: 0.1 }, { faceCount: 2, faceAreas: [1000, 400] })]);
    expect(referenceDrift(before, after, 0.02, FILE)).toEqual([
      { file: FILE, fixtureId: 'gender/pipeline-01', model: 'GenderModel2', kind: 'census', label: 'faceCount', before: 1, after: 2 },
      { file: FILE, fixtureId: 'gender/pipeline-01', model: 'GenderModel2', kind: 'census', label: 'faceAreas', before: '[1000]', after: '[1000, 400]' },
    ]);
  });
});

describe('driftSummary and driftLine', () => {
  it('summarises', () => {
    expect(driftSummary([])).toBe('no value moved by more than 0.02');
    const e = { file: 'a', fixtureId: 'x/pipeline-01', model: 'JawModel5', kind: 'score' as const, label: 'A', before: 0.5, after: 0.6, delta: 0.1 };
    expect(driftSummary([e, { ...e, file: 'b' }, { ...e, label: 'B' }])).toBe('3 values moved by more than 0.02 in 2 files');
    expect(driftLine(e)).toBe('- x/pipeline-01: score A 0.5 -> 0.6 (+0.1)');
    expect(driftLine({ ...e, kind: 'added', label: undefined, before: null, after: 'A', delta: undefined })).toBe('- x/pipeline-01: added - -> A');
  });
});
