import { describe, expect, it } from '@jest/globals';

import { compare, SCORE_TOLERANCE } from './comparator.ts';
import { hex, output, reference, resultFor } from './test-data.ts';

const ref = reference('CharacterFlawsModel3', [output('character-flaws/model-01', { A: 0.1, B: 0.5, C: 0.4 })]);
const expected = ref.outputs[0] ?? output('x/model-01');

function one(overrides: Parameters<typeof resultFor>[2]) {
  const [finding] = compare(ref, [resultFor(ref, expected, overrides)], 'android');
  if (!finding) throw new Error('no finding');
  return finding;
}

describe('compare (model level)', () => {
  it('passes identical results and fills in the diagnostics', () => {
    expect(one({})).toMatchObject({
      status: 'pass',
      maxAbsDiff: 0,
      worstLabel: 'A',
      expectedTop: ['B'],
      actualTop: 'B',
      inputHashMatch: true,
      platform: 'android',
      level: 'model',
      model: 'CharacterFlawsModel3',
    });
  });

  it('fails a different top label with top-label-mismatch', () => {
    const f = one({ topLabels: ['C'], scores: { A: 0.1, B: 0.49, C: 0.5 } });
    expect(f).toMatchObject({ status: 'fail', reason: 'top-label-mismatch', actualTop: 'C', expectedTop: ['B'] });
  });

  it('fails a score 0.0201 away and passes one exactly 0.02 away (FR-009)', () => {
    expect(SCORE_TOLERANCE).toBe(0.02);
    const off = one({ scores: { A: 0.1 + 0.0201, B: 0.5, C: 0.4 } });
    expect(off).toMatchObject({ status: 'fail', reason: 'score-out-of-tolerance', worstLabel: 'A', maxAbsDiff: 0.0201 });
    expect(off.message).toContain('|diff| 0.020100 > 0.02');
    expect(one({ scores: { A: 0.12, B: 0.5, C: 0.4 } }).status).toBe('pass');
  });

  it('compares every label, not only the top one (research A-11)', () => {
    const f = one({ scores: { A: 0.1, B: 0.5, C: 0.45 } });
    expect(f).toMatchObject({ status: 'fail', reason: 'score-out-of-tolerance', worstLabel: 'C' });
  });

  it('treats a missing label score as out of tolerance', () => {
    expect(one({ scores: { A: 0.1, B: 0.5 } })).toMatchObject({ status: 'fail', reason: 'score-out-of-tolerance', worstLabel: 'C' });
  });

  it('accepts any of the tied reference top labels', () => {
    const tied = reference('JawModel5', [output('jaw/model-01', { A: 0.4, B: 0.4, C: 0.2 })]);
    const out = tied.outputs[0] ?? output('jaw/model-01');
    const [f] = compare(tied, [resultFor(tied, out, { topLabels: ['B'], scores: { A: 0.39, B: 0.4, C: 0.21 } })], 'ios');
    expect(f).toMatchObject({ status: 'pass', expectedTop: ['A', 'B'], actualTop: 'B', platform: 'ios' });
  });

  it('fails a fixture with no result as missing-result', () => {
    expect(compare(ref, [], 'android')[0]).toMatchObject({ status: 'fail', reason: 'missing-result', actualTop: null });
  });

  it('fails when the bundled model differs from the one the reference was recorded with', () => {
    expect(one({ modelSha256: hex('9') })).toMatchObject({ status: 'fail', reason: 'stale-reference' });
  });

  it('reports the input hash match as a diagnostic only', () => {
    const f = one({ inputSha256: hex('c') });
    expect(f).toMatchObject({ status: 'pass', inputHashMatch: false });
  });
});

describe('compare (pipeline level)', () => {
  const pipe = reference('JawModel5', [output('jaw/pipeline-01', { A: 0.1, B: 0.6, C: 0.3 })], 'pipeline');
  const pout = pipe.outputs[0] ?? output('jaw/pipeline-01');

  it('checks the top label only, ignoring scores', () => {
    const [f] = compare(pipe, [resultFor(pipe, pout, { scores: { A: 0.3, B: 0.4, C: 0.3 } })], 'android');
    expect(f).toMatchObject({ status: 'pass', level: 'pipeline' });
    expect(f?.maxAbsDiff).toBeCloseTo(0.2);
  });

  it('fails a different top label', () => {
    const [f] = compare(pipe, [resultFor(pipe, pout, { topLabels: ['A'], scores: { A: 0.7, B: 0.2, C: 0.1 } })], 'android');
    expect(f).toMatchObject({ status: 'fail', reason: 'top-label-mismatch' });
  });

  it('fails no-face when the device finds no face', () => {
    const [f] = compare(pipe, [resultFor(pipe, pout, { faceFound: false, inputSha256: null, topLabels: [], scores: {} })], 'android');
    expect(f).toMatchObject({ status: 'fail', reason: 'no-face' });
    expect(f?.message).toContain('the device');
  });

  it('fails no-face when the reference recorded no face', () => {
    const none = reference('JawModel5', [{ fixtureId: 'jaw/pipeline-02', inputSha256: null, faceFound: false, topLabels: [], scores: {} }], 'pipeline');
    const nout = none.outputs[0] ?? output('jaw/pipeline-02');
    const [f] = compare(none, [resultFor(none, nout, { faceFound: true, inputSha256: hex('d'), topLabels: ['A'], scores: { A: 1, B: 0, C: 0 } })], 'android');
    expect(f).toMatchObject({ status: 'fail', reason: 'no-face' });
    expect(f?.message).toContain('the reference');
  });
});

describe('compare and the face census (009 contracts/golden-amendments.md)', () => {
  it('does not compare census values: detector output differs between builds', () => {
    const out = { ...output('character-flaws/pipeline-01', { A: 0.1, B: 0.5, C: 0.4 }), faceCount: 2, faceAreas: [2000, 900] };
    const pipelineRef = reference('CharacterFlawsModel3', [out], 'pipeline');
    const [finding] = compare(pipelineRef, [resultFor(pipelineRef, out, { faceCount: 1, faceAreas: [1500] })], 'ios');
    expect(finding?.status).toBe('pass');
  });
});
