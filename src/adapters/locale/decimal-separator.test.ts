import { decimalSeparator } from './decimal-separator';

describe('decimalSeparator (007 A-9)', () => {
  it.each([
    ['en', '.'],
    ['en-US', '.'],
    ['de', ','],
    ['es', ','],
  ])('%s → %j', (locale, separator) => {
    expect(decimalSeparator(locale)).toBe(separator);
  });

  it('gives "." for an invalid locale', () => {
    expect(decimalSeparator('not a locale!!')).toBe('.');
  });

  it('gives "." when Intl has no decimal part', () => {
    const spy = jest.spyOn(Intl, 'NumberFormat').mockImplementation(() => ({ formatToParts: () => [{ type: 'integer', value: '1' }] }) as unknown as Intl.NumberFormat);
    expect(decimalSeparator('xx')).toBe('.');
    spy.mockRestore();
  });
});
