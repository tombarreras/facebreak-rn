import type { EntitlementCachePort, StorePort } from '@facebreak/core';
import { DEFAULT_FAKE_STORE_SCRIPT } from '@facebreak/core';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { createStoreSetup, FAKE_STORE_KIND } from './fake-store';

describe('src/testing-stub/fake-store.ts (006 FR-032)', () => {
  it('returns the real store whatever is asked, with no controls', () => {
    const store = {} as StorePort;
    const cache = { read: () => null, write: () => Promise.resolve() } as EntitlementCachePort;
    const real = jest.fn(() => ({ store, packageName: 'com.thomasjbarrerasconsulting.faces' }));
    for (const options of [{ variant: 'production' as const }, { variant: 'test' as const, store: { kind: 'fake' as const, script: { ...DEFAULT_FAKE_STORE_SCRIPT, ownership: 'owned' as const, cacheSeed: 'premium' as const } } }]) {
      const setup = createStoreSetup(options, real, cache);
      expect(setup).toEqual({ kind: 'real-store-stub', store, packageName: 'com.thomasjbarrerasconsulting.faces', cache, controls: null });
    }
  });

  it('has no marker and no reset or grant path', () => {
    expect(FAKE_STORE_KIND).not.toContain('FACEBREAK_');
    const source = readFileSync(join(__dirname, 'fake-store.ts'), 'utf8');
    expect(source).not.toContain('FACEBREAK_FAKE_STORE');
    expect(source).not.toMatch(/reset\s*[:(]\s*\(|grant\s*\(|write\(null\)/);
  });
});
