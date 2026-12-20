// 008 research §6, A-19, A-30: the CLDR table generator (tasks T005). CLDR 49 data facts the app
// relies on are asserted here; note that CLDR 49 gives generic `ar` Latin digits and `ar-EG`
// Arabic-Indic digits, and `fr` a U+00A0 no-break space before % (U+202F is its group separator).
import { cldrLocaleOf, MissingCldrDataError, numberDataOf, pluralRulesOf, renderCldrData } from './build-cldr.ts';

describe('renderCldrData', () => {
  const tags = ['en', 'fr', 'es', 'ar', 'ar-EG', 'fa', 'hi', 'pl', 'ru', 'mt', 'zh-Hans'];
  const source = renderCldrData(tags);

  it('names CLDR 49.0.0 in the header and the version constant', () => {
    expect(source.split('\n')[0]).toContain('CLDR 49.0.0');
    expect(source).toContain('export const CLDR_VERSION = "49.0.0";');
  });

  it('has the percent patterns exactly as CLDR has them, invisible characters escaped', () => {
    expect(numberDataOf('fr').percentPattern).toBe('#,##0\u00a0%');
    expect(numberDataOf('fr').group).toBe('\u202f');
    expect(numberDataOf('es').percentPattern).toBe('#,##0\u00a0%');
    expect(numberDataOf('en').percentPattern).toBe('#,##0%');
    expect(source).toContain('percentPattern: "#,##0\\u00a0%"');
  });

  it('has the default numbering system digits', () => {
    expect(numberDataOf('ar-EG').numberingSystem).toBe('arab');
    expect(numberDataOf('ar-EG').digits).toBe('٠١٢٣٤٥٦٧٨٩');
    expect(numberDataOf('ar').numberingSystem).toBe('latn');
    expect(numberDataOf('fa').numberingSystem).toBe('arabext');
    expect(numberDataOf('hi').decimalPattern).toBe('#,##,##0.###');
  });

  it('has plural rule strings', () => {
    expect(Object.keys(pluralRulesOf('ar'))).toEqual(['zero', 'one', 'two', 'few', 'many', 'other']);
    expect(Object.keys(pluralRulesOf('pl'))).toEqual(['one', 'few', 'many', 'other']);
    expect(Object.keys(pluralRulesOf('ru'))).toEqual(['one', 'few', 'many', 'other']);
    expect(Object.keys(pluralRulesOf('mt'))).toEqual(['one', 'two', 'few', 'many', 'other']);
    expect(source).toContain('  "zh": {\n    other:');
  });

  it('maps tags CLDR lacks to their language', () => {
    expect(cldrLocaleOf('en-US')).toBe('en');
    expect(cldrLocaleOf('zh-Hans')).toBe('zh');
    expect(cldrLocaleOf('en-GB')).toBe('en-GB');
  });

  it('fails for a language CLDR does not have', () => {
    expect(() => renderCldrData(['en', 'qq'])).toThrow(MissingCldrDataError);
  });

  it('is byte-identical on a second run', () => {
    expect(renderCldrData(tags)).toBe(source);
  });
});
