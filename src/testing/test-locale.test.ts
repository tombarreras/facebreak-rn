import * as stub from '../testing-stub/test-locale';
import { TEST_LOCALE_KIND, testLocale } from './test-locale';

describe('testLocale (003 contracts/test-launch.md)', () => {
  it('returns the requested locale with the marker', () => {
    expect(testLocale('es')).toEqual({ kind: 'FACEBREAK_TEST_LOCALE', locale: 'es' });
    expect(testLocale('en').locale).toBe('en');
    expect(TEST_LOCALE_KIND).toBe('FACEBREAK_TEST_LOCALE');
  });
});

describe('src/testing-stub/test-locale.ts', () => {
  it('is always en, whatever is asked (research A-5)', () => {
    expect(stub.testLocale('es').locale).toBe('en');
    expect(stub.TEST_LOCALE_KIND).not.toMatch(/^FACEBREAK_/);
  });
});
