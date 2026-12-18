import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { decodeAndroidString, importDisplay, parseStringsXml, referencedNames } from './import-display.ts';

const FIXTURE = join(__dirname, '__fixtures__', 'native');
const COMMIT = '0123456789abcdef0123456789abcdef01234567';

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

describe('referencedNames', () => {
  it('finds R.string references and always adds the eleven classifier names', () => {
    const names = referencedNames(['x = R.string.b_name; y = R.string.a_name; z = R.string.a_name']);
    expect(names).toContain('a_name');
    expect(names).toContain('b_name');
    expect(names.filter((n) => n.startsWith('classifier_'))).toHaveLength(11);
    expect(names).toEqual([...names].sort());
  });
});

describe('importDisplay', () => {
  it('emits only the referenced names, keyed result.<name> or classifier.<id>, sorted, with the commit', () => {
    const { en, es } = importDisplay(FIXTURE, COMMIT);
    expect(en).toContain(COMMIT);
    expect(en).toContain('"result.apparent_age": "Apparent age:",');
    expect(en).toContain('"result.haircolor_touch_of": "Touch of ",');
    expect(en).toContain('"result.escapes": "It\'s a \\"test\\" \\\\ done\\nnext é",');
    expect(en).toContain('"result.entities": "Salt & Pepper <3 é",');
    expect(en).toContain('"result.spaces": "Two words",');
    expect(en).toContain('"classifier.age": "Age",');
    expect(en).toContain('"classifier.character-flaws": "Character Flaws",');
    expect(en).not.toContain('unused');
    expect(en).not.toContain('app_name');
    const keys = [...en.matchAll(/^ {2}"([^"]+)":/gm)].map((m) => m[1] ?? '');
    expect(keys).toEqual([...keys].sort());
    expect(es).toContain('"result.apparent_age": "Edad aparente:",');
    expect(es).toContain('"result.haircolor_touch_of": "Un toque de",');
    expect(es).toContain('"classifier.age": "Edad",');
    expect(es).not.toContain('"result.escapes"');
  });

  it('is byte-identical on a second run', () => {
    expect(importDisplay(FIXTURE, COMMIT)).toEqual(importDisplay(FIXTURE, COMMIT));
  });

  it('fails naming a referenced string missing from values/strings.xml, and never writes to the checkout', () => {
    const dir = mkdtempSync(join(tmpdir(), 'import-display-'));
    try {
      cpSync(FIXTURE, dir, { recursive: true });
      writeFileSync(join(dir, 'app', 'src', 'main', 'java', 'x', 'EyeColorClassifierProcessor.kt'), 'val a = R.string.not_there');
      const before = readFileSync(join(dir, 'app', 'src', 'main', 'res', 'values', 'strings.xml'), 'utf8');
      expect(() => importDisplay(dir, COMMIT)).toThrow(/not_there/);
      expect(readFileSync(join(dir, 'app', 'src', 'main', 'res', 'values', 'strings.xml'), 'utf8')).toBe(before);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
