import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { createFakeFrameSource, FakeFrameSource, fixtureIdList } from './fake-frame-source';

describe('src/testing-stub/fake-frame-source.ts', () => {
  it('throws when constructed, saying the fake source is not available in production', () => {
    expect(() => new FakeFrameSource({ fixtureId: 'synthetic/gradient' })).toThrow(/not available in production/);
    expect(() => createFakeFrameSource({ fixtureId: 'synthetic/gradient' })).toThrow(/not available in production/);
    expect(() => fixtureIdList('a,b')).toThrow(/not available in production/);
  });

  it('does not contain the fake source sentinel', () => {
    const text = readFileSync(join(__dirname, 'fake-frame-source.ts'), 'utf8');
    expect(text).not.toContain(['FACEBREAK', 'FAKE', 'FRAME', 'SOURCE'].join('_'));
  });
});
