// The Android string decoder (moved unchanged from 003's import-display.test.ts by 008, tasks T013;
// spec Edge Cases: escapes, entities, comments dropped, markup rejected).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { decodeAndroidString, parseStringResources, parseStringsXml } from './android-strings.ts';

const FIXTURE = join(__dirname, '__fixtures__', 'native');

describe('decodeAndroidString (contracts/strings.md § Tables)', () => {
  it('decodes Android escapes and XML entities', () => {
    expect(decodeAndroidString("It\\'s a \\\"test\\\" \\\\ done\\nnext \\u00e9")).toBe('It\'s a "test" \\ done\nnext é');
    expect(decodeAndroidString('Salt &amp; Pepper &lt;3 &#233; &#x41; &quot;q&quot; &apos;')).toBe('Salt & Pepper <3 é A q \'');
  });

  it('removes surrounding quotes and keeps the spaces inside them', () => {
    expect(decodeAndroidString('"Touch of "')).toBe('Touch of ');
    expect(decodeAndroidString('"  a  b  "')).toBe('  a  b  ');
  });

  it('collapses unquoted whitespace and trims it', () => {
    expect(decodeAndroidString('  Two   words  ')).toBe('Two words');
    expect(decodeAndroidString('')).toBe('');
  });

  it('rejects unbalanced quotes and unknown entities', () => {
    expect(() => decodeAndroidString('"open')).toThrow(/unbalanced/);
    expect(() => decodeAndroidString('&nbsp;')).toThrow(/entity/);
  });
});

describe('parseStringsXml', () => {
  it('reads every string, skipping comments', () => {
    const strings = parseStringsXml(readFileSync(join(FIXTURE, 'app', 'src', 'main', 'res', 'values', 'strings.xml'), 'utf8'));
    expect(strings.get('apparent_age')).toBe('Apparent age:');
    expect(strings.get('haircolor_touch_of')).toBe('Touch of ');
    expect(strings.has('commented_out')).toBe(false);
  });
});

describe('parseStringResources', () => {
  it('keeps file order and the translatable flag', () => {
    const resources = parseStringResources(readFileSync(join(FIXTURE, 'app', 'src', 'main', 'res', 'values', 'strings.xml'), 'utf8'));
    expect(resources.find((r) => r.name === 'app_name')?.translatable).toBe(false);
    expect(resources.find((r) => r.name === 'apparent_age')).toEqual({ name: 'apparent_age', text: 'Apparent age:', translatable: true });
    expect(resources.some((r) => r.name === 'commented_out')).toBe(false);
  });

  it('rejects markup', () => {
    expect(() => parseStringResources('<resources><string name="b">a <b>bold</b></string></resources>')).toThrow(/markup/);
    expect(() => parseStringsXml('<resources><string name="b">a <i>x</i></string></resources>')).toThrow(/markup/);
  });

  it('reads self-closing strings as empty', () => {
    expect(parseStringResources('<resources><string name="space" translatable="false" /></resources>')).toEqual([{ name: 'space', text: '', translatable: false }]);
  });
});
