// 008 FR-002 to FR-007, SC-003: the native import on the fixture tree (tasks T016).
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { ImportOptions } from './import.ts';
import { ImportInputError, importNative, openccTwToCn, referencedNames, writeImport } from './import.ts';
import type { NativeMapping } from './native-map.ts';
import type { RecordFile } from './records.ts';
import { loadRecords, renderRecordFile } from './records.ts';

const FIXTURE = join(__dirname, '__fixtures__', 'native');
const SEED = join(__dirname, '__fixtures__', 'records');
const COMMIT = '0123456789abcdef0123456789abcdef01234567';

const CLASSIFIERS: Record<string, string> = {
  classifier_detect_age: 'classifier.age',
  classifier_detect_ancestry: 'classifier.ancestry',
  classifier_character: 'classifier.character',
  classifier_character_flaws: 'classifier.character-flaws',
  classifier_emotions: 'classifier.emotions',
  classifier_eye_color: 'classifier.eye-color',
  classifier_face_shape: 'classifier.face-shape',
  classifier_gender: 'classifier.gender',
  classifier_hair_color: 'classifier.hair-color',
  classifier_hair_style: 'classifier.hair-style',
  classifier_physical_features: 'classifier.physical-features',
};

const MAP: Record<string, NativeMapping> = {
  ...Object.fromEntries(Object.entries(CLASSIFIERS).map(([name, key]) => [name, { kind: 'key', key } as NativeMapping])),
  unused: { kind: 'exclude', reason: 'superseded', note: 'fixture' },
  old_ads: { kind: 'exclude', reason: 'retired', note: 'fixture' },
  apparent_age: { kind: 'fragment', usedBy: ['result.age.single', 'result.age.range'], key: 'result.apparent_age' },
  years: { kind: 'fragment', usedBy: ['result.age.range'], key: 'result.years' },
  to: { kind: 'fragment', usedBy: ['result.age.range'], key: 'result.to' },
  escapes: { kind: 'key', key: 'result.escapes' as never },
  entities: { kind: 'key', key: 'result.entities' as never },
  haircolor_touch_of: { kind: 'key', key: 'result.haircolor_touch_of' },
  spaces: { kind: 'key', key: 'result.spaces' as never },
};

const FOLDERS: Record<string, string> = {
  'values-ar-rEG': 'ar-EG',
  'values-b+fil': 'fil',
  'values-es': 'es',
  'values-in': 'id',
  'values-iw': 'he',
  'values-ja': 'ja',
  'values-no': 'nb',
  'values-zh': 'zh-Hant',
};

const COMBINED = {
  'result.age.single': '{apparent_age} {age}',
  'result.age.range': '{apparent_age} {age} {years} ({min} {to} {max})',
};

const ENGLISH = { 'result.age.single': 'Apparent age: {age}', 'result.age.range': 'Apparent age: {age} years ({min} to {max})' };

function options(overrides: Partial<ImportOptions> = {}): ImportOptions {
  return { nativeRoot: FIXTURE, commit: COMMIT, existing: new Map(), map: MAP, folderTags: FOLDERS, combined: COMBINED, english: ENGLISH, ...overrides };
}

function seeded(): Map<string, RecordFile> {
  return new Map([['ja', JSON.parse(readFileSync(join(SEED, 'ja.json'), 'utf8')) as RecordFile]]);
}

describe('referencedNames', () => {
  it('finds R.string references and always adds the eleven classifier names', () => {
    const names = referencedNames(['x = R.string.b_name; y = R.string.a_name; z = R.string.a_name']);
    expect(names).toContain('a_name');
    expect(names).toContain('b_name');
    expect(names.filter((n) => n.startsWith('classifier_'))).toHaveLength(11);
    expect(names).toEqual([...names].sort());
  });
});

describe('importNative', () => {
  it('maps folders to tags, including b+fil, in, iw, no, ar-rEG and zh, plus zh-Hans (FR-002)', () => {
    const result = importNative(options());
    expect([...result.records.keys()]).toEqual(['ar-EG', 'es', 'fil', 'he', 'id', 'ja', 'nb', 'zh-Hans', 'zh-Hant']);
    expect(result.records.get('fil')?.native.folder).toBe('values-b+fil');
    expect(result.records.get('id')?.entries['classifier.age']?.value).toBe('Usia');
    expect(result.records.get('he')?.entries['classifier.age']?.value).toBe('גיל');
    expect(result.records.get('nb')?.entries['classifier.age']?.value).toBe('Alder');
    expect(result.records.get('zh-Hans')?.native.folder).toBeNull();
  });

  it('writes native entries with their evidence, escapes resolved and comments dropped', () => {
    const ja = importNative(options()).records.get('ja');
    expect(ja?.entries['result.escapes']).toEqual({ value: "'引用'", origin: 'native', native: { names: ['escapes'], text: ["'引用'"] } });
    expect(ja?.entries['classifier.age']).toMatchObject({ value: '年齢', origin: 'native' });
  });

  it('never writes retired strings and skips translatable="false"', () => {
    const result = importNative(options());
    const fil = result.records.get('fil');
    expect(JSON.stringify(fil)).not.toContain('personalized');
    expect(result.enResults).not.toContain('app_name');
    expect(result.nativeNames).not.toContain('app_name');
    expect((JSON.parse(result.nativeNames) as { names: string[] }).names).toContain('old_ads');
    expect(result.summary).toEqual({ translatable: 20, imported: 15, fragments: 3, retired: 1, superseded: 1 });
  });

  it('derives combined messages from that locale\'s fragments, pending review (FR-005)', () => {
    const result = importNative(options());
    const ja = result.records.get('ja');
    expect(ja?.entries['result.age.range']).toEqual({
      value: '見た目の年齢： {age} 歳 ({min} 〜 {max})',
      origin: 'derived',
      native: { names: ['apparent_age', 'years', 'to'], text: ['見た目の年齢：', '歳', '〜'] },
      review: 'pending',
    });
    expect(ja?.entries['result.age.single']?.value).toBe('見た目の年齢： {age}');
    expect(result.records.get('ar-EG')?.entries['result.age.range']?.value).toBe('العمر الظاهر: {age} سنة ({min} إلى {max})');
    // es lacks `years` and `to`: no range message, the parent/English fallback applies.
    expect(result.records.get('es')?.entries['result.age.range']).toBeUndefined();
    expect(result.records.get('es')?.entries['result.age.single']?.value).toBe('Edad aparente: {age}');
  });

  it('keeps reviewed derived entries reviewed when their text is unchanged', () => {
    const first = importNative(options()).records;
    const ja = first.get('ja') as RecordFile;
    const reviewed: RecordFile = { ...ja, entries: { ...ja.entries, 'result.age.single': { ...ja.entries['result.age.single'], origin: 'derived', review: 'reviewed' } } };
    const again = importNative(options({ existing: new Map([['ja', reviewed]]) })).records.get('ja');
    expect(again?.entries['result.age.single']?.review).toBe('reviewed');
  });

  it('converts zh-Hant to zh-Hans with OpenCC tw→cn as derived entries', () => {
    const result = importNative(options());
    expect(result.records.get('zh-Hans')?.entries['classifier.age']).toEqual({
      value: '年龄',
      origin: 'derived',
      native: { names: ['classifier_detect_age'], text: ['年齡'] },
      derivedFrom: 'opencc tw→cn',
      review: 'pending',
    });
    // tw → cn converts characters, not regional vocabulary (軟體 stays 软体): the zh-Hans review fixes that (research §12).
    expect(openccTwToCn('軟體設定')).toBe('软体设定');
    expect(result.records.get('zh-Hans')?.entries['result.spaces']?.value).toBe('软体设定');
  });

  it('keeps edited entries and reports changed native evidence as a conflict (FR-007)', () => {
    const result = importNative(options({ existing: seeded() }));
    const ja = result.records.get('ja');
    expect(ja?.entries['classifier.age']).toMatchObject({ value: '年代', origin: 'machine' });
    expect(result.conflicts).toEqual(['CONFLICT ja classifier.age: native was "年" now "年齢"; kept "年代"']);
    // result.escapes: the replaced native text is unchanged, so no conflict.
    expect(ja?.entries['result.escapes']).toMatchObject({ value: '「引用」', origin: 'human' });
    expect(ja?.entries['result.age.range']?.origin).toBe('derived');
  });

  it('fails with exit-2 input errors on an unmapped name or an unknown folder, writing nothing (FR-004)', () => {
    const map = { ...MAP };
    delete map.spaces;
    expect(() => importNative(options({ map }))).toThrow(ImportInputError);
    expect(() => importNative(options({ map }))).toThrow(/unmapped native strings.*spaces/);
    const folders = { ...FOLDERS };
    delete folders['values-iw'];
    expect(() => importNative(options({ folderTags: folders }))).toThrow(/unknown native locale folders.*values-iw/);
  });

  it('fails when a combined English template differs from en.ts', () => {
    expect(() => importNative(options({ english: { ...ENGLISH, 'result.age.single': 'Age: {age}' } }))).toThrow(/combined result.age.single/);
  });

  it('fails naming a referenced string missing from values/strings.xml, never writing to the checkout', () => {
    const dir = mkdtempSync(join(tmpdir(), 'i18n-import-'));
    try {
      cpSync(FIXTURE, dir, { recursive: true });
      writeFileSync(join(dir, 'app', 'src', 'main', 'java', 'x', 'EyeColorClassifierProcessor.kt'), 'val a = R.string.not_there');
      const before = readFileSync(join(dir, 'app', 'src', 'main', 'res', 'values', 'strings.xml'), 'utf8');
      expect(() => importNative(options({ nativeRoot: dir }))).toThrow(/not_there/);
      expect(readFileSync(join(dir, 'app', 'src', 'main', 'res', 'values', 'strings.xml'), 'utf8')).toBe(before);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('emits en-results with the referenced names only, sorted, with the commit (003 behaviour)', () => {
    const { enResults } = importNative(options());
    expect(enResults).toContain(COMMIT);
    expect(enResults).toContain('"result.apparent_age": "Apparent age:",');
    expect(enResults).toContain('"result.escapes": "It\'s a \\"test\\" \\\\ done\\nnext é",');
    expect(enResults).toContain('"classifier.age": "Age",');
    expect(enResults).not.toContain('unused');
    const keys = [...enResults.matchAll(/^ {2}"([^"]+)":/gm)].map((m) => m[1] ?? '');
    expect(keys).toEqual([...keys].sort());
  });

  it('is byte-identical on a second run into a temp copy (SC-003)', () => {
    const dir = mkdtempSync(join(tmpdir(), 'i18n-import-repo-'));
    try {
      const keys = new Set(['classifier.age', 'classifier.ancestry', 'classifier.character', 'classifier.character-flaws', 'classifier.emotions', 'classifier.eye-color', 'classifier.face-shape', 'classifier.gender', 'classifier.hair-color', 'classifier.hair-style', 'classifier.physical-features', 'result.apparent_age', 'result.years', 'result.to', 'result.escapes', 'result.entities', 'result.haircolor_touch_of', 'result.spaces', 'result.age.single', 'result.age.range']);
      const run = (): Map<string, string> => {
        const existing = loadRecords(join(dir, 'i18n', 'locales'), keys);
        const result = importNative(options({ existing }));
        writeImport(dir, result);
        const out = new Map<string, string>();
        for (const name of readdirSync(join(dir, 'i18n', 'locales')).sort()) out.set(name, readFileSync(join(dir, 'i18n', 'locales', name), 'utf8'));
        out.set('native-names.json', readFileSync(join(dir, 'i18n', 'native-names.json'), 'utf8'));
        out.set('en-results.ts', readFileSync(join(dir, 'packages', 'core', 'src', 'i18n', 'en-results.ts'), 'utf8'));
        return out;
      };
      mkdirSync(join(dir, 'packages', 'core', 'src', 'i18n'), { recursive: true });
      const first = run();
      const second = run();
      expect(second).toEqual(first);
      const ja = first.get('ja.json') ?? '';
      expect(ja.endsWith('}\n')).toBe(true);
      expect(ja).toBe(renderRecordFile(JSON.parse(ja) as RecordFile));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
