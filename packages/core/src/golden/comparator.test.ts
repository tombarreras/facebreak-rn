import { describe, expect, it } from '@jest/globals';

import { compare, PIPELINE_CLOSE_CALL, PIPELINE_MAX_DIFF, SCORE_TOLERANCE } from './comparator.ts';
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

  it('tolerates score differences up to PIPELINE_MAX_DIFF when the top label matches', () => {
    const [f] = compare(pipe, [resultFor(pipe, pout, { scores: { A: 0.25, B: 0.45, C: 0.3 } })], 'android');
    expect(f).toMatchObject({ status: 'pass', level: 'pipeline' });
    expect(f?.maxAbsDiff).toBeCloseTo(0.15);
  });

  it('fails a score further than PIPELINE_MAX_DIFF away even when the top label matches', () => {
    expect(PIPELINE_MAX_DIFF).toBe(0.15);
    const [f] = compare(pipe, [resultFor(pipe, pout, { scores: { A: 0.3, B: 0.4, C: 0.3 } })], 'android');
    expect(f).toMatchObject({ status: 'fail', reason: 'score-out-of-tolerance', worstLabel: 'A' });
    expect(f?.message).toContain('> 0.15');
  });

  describe('close calls (001 FR-010, amended 2026-12-15)', () => {
    // The CI case from run 48303084409: HairStyleModel4 on gender/pipeline-02, x86_64.
    const close = reference('HairStyleModel4', [output('gender/pipeline-02', { Braided: 0.316406, Medium: 0.28125, Mullet: 0.128906 })], 'pipeline');
    const cout = close.outputs[0] ?? output('gender/pipeline-02');

    it('passes a flip between labels within PIPELINE_CLOSE_CALL in both reference and device', () => {
      expect(PIPELINE_CLOSE_CALL).toBe(0.1);
      const [f] = compare(close, [resultFor(close, cout, { topLabels: ['Medium'], scores: { Braided: 0.261719, Medium: 0.347656, Mullet: 0.125 } })], 'android');
      expect(f).toMatchObject({ status: 'pass', actualTop: 'Medium', expectedTop: ['Braided'] });
      expect(f?.message).toContain('close call');
    });

    it('fails a flip the device makes by more than PIPELINE_CLOSE_CALL', () => {
      const [f] = compare(close, [resultFor(close, cout, { topLabels: ['Medium'], scores: { Braided: 0.2, Medium: 0.42, Mullet: 0.12 } })], 'android');
      expect(f).toMatchObject({ status: 'fail', reason: 'top-label-mismatch' });
    });

    it('fails a flip to a label the reference had far below the top', () => {
      const [f] = compare(close, [resultFor(close, cout, { topLabels: ['Mullet'], scores: { Braided: 0.25, Medium: 0.24, Mullet: 0.26 } })], 'android');
      expect(f).toMatchObject({ status: 'fail', reason: 'top-label-mismatch' });
    });

    it('still fails a close-call flip whose scores moved beyond PIPELINE_MAX_DIFF', () => {
      const [f] = compare(close, [resultFor(close, cout, { topLabels: ['Medium'], scores: { Braided: 0.25, Medium: 0.33, Mullet: 0.3 } })], 'android');
      expect(f).toMatchObject({ status: 'fail', reason: 'score-out-of-tolerance', worstLabel: 'Mullet' });
    });

    it('never applies at model level', () => {
      const m = reference('HairStyleModel4', [output('hair-style/model-01', { Braided: 0.316406, Medium: 0.28125, Mullet: 0.128906 })]);
      const mout = m.outputs[0] ?? output('hair-style/model-01');
      const [f] = compare(m, [resultFor(m, mout, { topLabels: ['Medium'], scores: { Braided: 0.31, Medium: 0.32, Mullet: 0.128906 } })], 'android');
      expect(f).toMatchObject({ status: 'fail', reason: 'top-label-mismatch' });
    });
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
