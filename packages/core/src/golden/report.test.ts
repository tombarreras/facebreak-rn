import { describe, expect, it } from '@jest/globals';

import type { GoldenFinding } from './comparator.ts';
import { buildReport, failLine, formatReportMarkdown } from './report.ts';

function finding(partial: Partial<GoldenFinding>): GoldenFinding {
  return {
    fixtureId: 'jaw/model-01',
    model: 'JawModel5',
    level: 'model',
    platform: 'android',
    status: 'pass',
    maxAbsDiff: 0,
    worstLabel: 'A',
    expectedTop: ['A'],
    actualTop: 'A',
    inputHashMatch: true,
    message: 'max |diff| 0.000000',
    ...partial,
  };
}

const failing = finding({
  model: 'CharacterFlawsModel3',
  fixtureId: 'character-flaws/model-03',
  status: 'fail',
  reason: 'score-out-of-tolerance',
  maxAbsDiff: 0.046875,
  worstLabel: 'Vain',
  message: 'Vain 0.414063 vs 0.460938 (|diff| 0.046875 > 0.02)',
});

describe('buildReport', () => {
  it('sorts failures first, then by model and fixture', () => {
    const report = buildReport('android', [
      finding({ model: 'JawModel5', fixtureId: 'jaw/model-02' }),
      finding({ model: 'AgeModel5', fixtureId: 'age/model-01' }),
      failing,
      finding({ model: 'JawModel5', fixtureId: 'jaw/model-01' }),
    ]);
    expect(report.findings.map((f) => f.fixtureId)).toEqual(['character-flaws/model-03', 'age/model-01', 'jaw/model-01', 'jaw/model-02']);
    expect(report.passed).toBe(false);
  });

  it('summarises each level', () => {
    const report = buildReport('ios', [finding({}), failing, finding({ level: 'pipeline', fixtureId: 'jaw/pipeline-01' })]);
    expect(report.levels).toEqual({ model: { total: 2, passed: 1, failed: 1 }, pipeline: { total: 1, passed: 1, failed: 0 } });
  });

  it('shows a non-null golden-results error as a failure', () => {
    const report = buildReport('android', [finding({})], 'model JawModel5 failed to load');
    expect(report.passed).toBe(false);
    expect(report.findings[0]).toMatchObject({ status: 'fail', reason: 'run-error', message: 'model JawModel5 failed to load' });
  });
});

describe('formatReportMarkdown', () => {
  it('starts with one FAIL line per failure in the contract format', () => {
    const text = formatReportMarkdown(buildReport('android', [finding({}), failing]));
    expect(text.split('\n')[0]).toBe(
      'FAIL  CharacterFlawsModel3  character-flaws/model-03  model  score-out-of-tolerance  Vain 0.414063 vs 0.460938 (|diff| 0.046875 > 0.02)',
    );
    expect(failLine(failing)).toBe(text.split('\n')[0]);
    expect(text).toContain('| model | 2 | 1 | 1 |');
    expect(text).toContain('Result: FAIL');
  });

  it('has no FAIL lines when everything passed', () => {
    const text = formatReportMarkdown(buildReport('android', [finding({})]));
    expect(text).not.toContain('FAIL  ');
    expect(text).toContain('Result: PASS');
  });
});
