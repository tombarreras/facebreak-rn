import { describe, expect, it } from '@jest/globals';

import { buildLicenceList, compareEntries, mavenEntries, normaliseLicenceUrl, npmEntries, podEntries, spdxIdentifiers } from './merge.ts';
import type { KnownLicences, LicenceEntry } from './schema.ts';
import { LicenceError } from './schema.ts';

const KNOWN: KnownLicences = {
  spdxTexts: { MIT: 'MIT License\n\nPermission is hereby granted…', 'Apache-2.0': 'Apache License\nVersion 2.0…', ISC: 'ISC License…' },
  byUrl: {
    'https://developer.android.com/studio/terms.html': { licence: 'Android Software Development Kit License', text: 'Android SDK terms…' },
    'https://developers.google.com/ml-kit/terms': { licence: 'ML Kit Terms of Service', text: 'ML Kit terms…' },
    'http://www.apache.org/licenses/LICENSE-2.0.txt': { licence: 'Apache-2.0', text: 'Apache License\nVersion 2.0…' },
  },
  byName: { 'The Apache Software License, Version 2.0': 'Apache-2.0', 'MIT License': 'MIT' },
};

const npm = (overrides: Partial<Parameters<typeof npmEntries>[0][number]> = {}) => ({ name: 'pkg', version: '1.0.0', licenseField: 'MIT', licenseFileText: null, homepage: null, ...overrides });

function thrown(fn: () => unknown): LicenceError {
  try {
    fn();
  } catch (error) {
    if (error instanceof LicenceError) return error;
    throw error;
  }
  throw new Error('expected a LicenceError');
}

describe('npmEntries (contracts/licenses-build.md § Core)', () => {
  it('an MIT package with its own file keeps the file text', () => {
    expect(npmEntries([npm({ name: 'react-native', version: '0.88.1', licenseFileText: 'MIT License\n\nCopyright (c) Meta', homepage: 'https://reactnative.dev' })], KNOWN)).toEqual([
      { id: 'npm:react-native@0.88.1', source: 'npm', name: 'react-native', version: '0.88.1', licence: 'MIT', text: 'MIT License\n\nCopyright (c) Meta', url: 'https://reactnative.dev' },
    ]);
  });

  it('a package with only "license": "Apache-2.0" gets the SPDX text', () => {
    const [entry] = npmEntries([npm({ licenseField: 'Apache-2.0' })], KNOWN);
    expect(entry?.licence).toBe('Apache-2.0');
    expect(entry?.text).toBe(KNOWN.spdxTexts['Apache-2.0']);
  });

  it('an (MIT OR Apache-2.0) expression is kept as written, with both texts', () => {
    const [entry] = npmEntries([npm({ licenseField: '(MIT OR Apache-2.0)' })], KNOWN);
    expect(entry?.licence).toBe('(MIT OR Apache-2.0)');
    expect(entry?.text).toContain('MIT License');
    expect(entry?.text).toContain('Apache License');
  });

  it('SEE LICENSE IN uses the file', () => {
    const [entry] = npmEntries([npm({ licenseField: 'SEE LICENSE IN LICENSE.md', licenseFileText: 'Custom terms' })], KNOWN);
    expect(entry?.text).toBe('Custom terms');
  });

  it('UNLICENSED, a missing field without a file, an unknown identifier without a file, and SEE LICENSE IN without a file → LicenceError naming each (SC-006)', () => {
    const error = thrown(() =>
      npmEntries(
        [
          npm({ name: 'deliberately-unlicensed', licenseField: 'UNLICENSED' }),
          npm({ name: 'no-field', licenseField: null }),
          npm({ name: 'unknown-id', licenseField: 'WTFPL' }),
          npm({ name: 'see-file', licenseField: 'SEE LICENSE IN x' }),
          npm({ name: 'fine' }),
        ],
        KNOWN,
      ),
    );
    expect(error.components).toEqual(['deliberately-unlicensed@1.0.0', 'no-field@1.0.0', 'unknown-id@1.0.0', 'see-file@1.0.0']);
    expect(error.message).toContain('deliberately-unlicensed@1.0.0');
  });

  it('UNLICENSED with a file is still refused', () => {
    expect(() => npmEntries([npm({ licenseField: 'UNLICENSED', licenseFileText: 'All rights reserved' })], KNOWN)).toThrow(LicenceError);
  });

  it('splits SPDX expressions into identifiers', () => {
    expect(spdxIdentifiers('(MIT OR Apache-2.0) AND BSD-3-Clause WITH LLVM-exception')).toEqual(['MIT', 'Apache-2.0', 'BSD-3-Clause', 'LLVM-exception']);
  });
});

describe('mavenEntries', () => {
  const maven = (pomLicenses: { name: string | null; url: string | null }[], group = 'androidx.core', artifact = 'core') => ({ group, artifact, version: '1.13.1', pomLicenses });

  it('an AndroidX POM with the Apache URL', () => {
    const [entry] = mavenEntries([maven([{ name: 'The Apache Software License, Version 2.0', url: 'https://www.apache.org/licenses/LICENSE-2.0.txt' }])], KNOWN);
    expect(entry).toMatchObject({ id: 'android:androidx.core:core@1.13.1', source: 'android', name: 'androidx.core:core', licence: 'Apache-2.0' });
  });

  it('an ML Kit POM mapped by URL', () => {
    const [entry] = mavenEntries([maven([{ name: null, url: 'https://developers.google.com/ml-kit/terms' }], 'com.google.mlkit', 'face-detection')], KNOWN);
    expect(entry).toMatchObject({ licence: 'ML Kit Terms of Service', text: 'ML Kit terms…', url: 'https://developers.google.com/ml-kit/terms' });
  });

  it('a POM licence known by name only', () => {
    const [entry] = mavenEntries([maven([{ name: 'MIT License', url: 'https://example.com/mit' }])], KNOWN);
    expect(entry?.licence).toBe('MIT');
  });

  it('an unknown POM licence, or none, → LicenceError naming it', () => {
    const error = thrown(() => mavenEntries([maven([{ name: 'Mystery', url: 'https://example.com/x' }], 'com.example', 'mystery'), maven([], 'com.example', 'bare')], KNOWN));
    expect(error.components).toEqual(['com.example:mystery:1.13.1', 'com.example:bare:1.13.1']);
  });

  it('normalises licence URLs', () => {
    expect(normaliseLicenceUrl('HTTPS://www.Apache.org/licenses/LICENSE-2.0.txt/')).toBe('apache.org/licenses/license-2.0.txt');
  });
});

describe('podEntries', () => {
  it('keeps the acknowledgement text', () => {
    expect(podEntries([{ name: 'RNScreens', version: '4.30.1', licenseType: 'MIT', text: 'The MIT License…' }], KNOWN)).toEqual([
      { id: 'ios:rnscreens@4.30.1', source: 'ios', name: 'RNScreens', version: '4.30.1', licence: 'MIT', text: 'The MIT License…', url: null },
    ]);
  });

  it('an empty text → LicenceError', () => {
    const error = thrown(() => podEntries([{ name: 'Empty', version: '1', licenseType: 'MIT', text: '  ' }], KNOWN));
    expect(error.components).toEqual(['Empty@1']);
  });

  it('a pod without a type is labelled from its text', () => {
    expect(podEntries([{ name: 'X', version: '1', licenseType: null, text: 'terms' }], KNOWN)[0]?.licence).toBe('See licence text');
  });
});

describe('buildLicenceList', () => {
  const entry = (overrides: Partial<LicenceEntry>): LicenceEntry => ({ id: 'x', source: 'npm', name: 'x', version: '1', licence: 'MIT', text: 't', url: null, ...overrides });

  it('puts attributions first, then sorts by name, and dedupes on source + name + version', () => {
    const list = buildLicenceList(
      'android',
      [
        [entry({ name: 'zeta' }), entry({ name: 'Alpha' }), entry({ name: 'zeta' })],
        [entry({ name: 'Crown', source: 'asset', version: null }), entry({ name: 'beta', source: 'android' })],
      ],
      ['package-lock.json', 'maven'],
    );
    expect(list.version).toBe(1);
    expect(list.platform).toBe('android');
    expect(list.generatedFrom).toEqual(['package-lock.json', 'maven']);
    expect(list.entries.map((e) => `${e.source}:${e.name}`)).toEqual(['asset:Crown', 'npm:Alpha', 'android:beta', 'npm:zeta']);
  });

  it('an empty licence or text → LicenceError naming the component (FR-053)', () => {
    const error = thrown(() => buildLicenceList('js-only', [[entry({ name: 'a', licence: '' }), entry({ name: 'b', text: '' })]], []));
    expect(error.components).toEqual(['a@1', 'b@1']);
  });

  it('compareEntries orders the same name by version', () => {
    expect(compareEntries(entry({ version: '1' }), entry({ version: '2' }))).toBeLessThan(0);
    expect(compareEntries(entry({ source: 'android' }), entry({ source: 'npm' }))).toBeLessThan(0);
  });
});
