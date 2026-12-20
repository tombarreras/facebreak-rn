import { TEST_LOCALE_KIND, testLocale } from './test-locale';

describe('src/testing-stub/test-locale.ts (008 research A-22)', () => {
  it('ignores the request and keeps production on English until the release switch', () => {
    expect(testLocale(['es'])).toEqual({ kind: TEST_LOCALE_KIND, tags: ['en'] });
    expect(testLocale()).toEqual({ kind: TEST_LOCALE_KIND, tags: ['en'] });
    expect(TEST_LOCALE_KIND).toBe('test-locale-stub');
  });
});
