import { CHECK_IDS } from '@facebreak/core';

import { RUNNERS, runnerProblems } from './index.ts';

describe('RUNNERS (009 FR-031)', () => {
  it('has exactly one runner per check definition', () => {
    expect(runnerProblems(CHECK_IDS, RUNNERS)).toEqual([]);
  });

  it('names a definition with no runner', () => {
    expect(runnerProblems([...CHECK_IDS, 'demo'], RUNNERS)).toEqual(['demo has no runner']);
  });

  it('names a runner with no definition', () => {
    expect(runnerProblems(CHECK_IDS, { ...RUNNERS, demo: () => undefined })).toEqual(['demo has no definition']);
  });
});
