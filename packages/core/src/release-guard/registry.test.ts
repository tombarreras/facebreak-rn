import { describe, expect, it } from '@jest/globals';

import type { BundleFile, SourceModule, SurfaceRegistry } from './registry.ts';
import { containsBytes, coverageFindings, markerFindings, parseSurfaceRegistry, SurfaceRegistryError } from './registry.ts';

const FAKE = { name: 'fake-frame-source', spec: '001-test-ci-foundation', requirement: 'FR-006', kind: 'code', markers: ['FACEBREAK_FAKE_FRAME_SOURCE'], modules: ['fake-frame-source.ts', 'fixture-assets.ts'] };
const RUNNER = { name: 'golden-runner', spec: '001-test-ci-foundation', requirement: 'FR-010', kind: 'code', markers: ['FACEBREAK_GOLDEN_RUNNER'], modules: ['golden-runner.ts'] };

function registry(...surfaces: unknown[]): unknown {
  return { version: 1, surfaces };
}

function problem(value: unknown): string {
  try {
    parseSurfaceRegistry(value);
  } catch (error) {
    expect(error).toBeInstanceOf(SurfaceRegistryError);
    return (error as Error).message;
  }
  throw new Error('expected parseSurfaceRegistry to throw');
}

describe('parseSurfaceRegistry', () => {
  it('accepts a valid registry sorted by name', () => {
    const parsed = parseSurfaceRegistry(registry(FAKE, RUNNER, { ...FAKE, name: 'pseudo-locales', kind: 'data', markers: ['FACEBREAK_PSEUDO_LOCALE'], modules: ['locales/'], native: false }));
    expect(parsed.surfaces.map((s) => s.name)).toEqual(['fake-frame-source', 'golden-runner', 'pseudo-locales']);
  });

  it.each([
    ['a non-object', [], /^surfaces\.json: must be a JSON object$/],
    ['a wrong version', { version: 2, surfaces: [] }, /^surfaces\.json: version must be 1$/],
    ['a non-kebab-case name', registry({ ...FAKE, name: 'FakeFrameSource' }), /^surfaces\.json: .*name must be kebab-case/],
    ['a duplicate name', registry(FAKE, { ...FAKE, markers: ['FACEBREAK_OTHER_MARKER'] }), /^surfaces\.json: surface name fake-frame-source is not unique$/],
    ['an empty marker list', registry({ ...FAKE, markers: [] }), /^surfaces\.json: surface fake-frame-source: markers must be a non-empty list/],
    ['an empty marker', registry({ ...FAKE, markers: [''] }), /^surfaces\.json: surface fake-frame-source: markers has an empty/],
    ['a marker that does not match the pattern', registry({ ...FAKE, markers: ['FAKE_FRAME'] }), /^surfaces\.json: surface fake-frame-source: marker FAKE_FRAME does not match/],
    ['a too-short marker', registry({ ...FAKE, markers: ['FACEBREAK_AB'] }), /does not match/],
    ['a marker used by two surfaces', registry(FAKE, { ...RUNNER, markers: ['FACEBREAK_FAKE_FRAME_SOURCE'] }), /^surfaces\.json: marker FACEBREAK_FAKE_FRAME_SOURCE is used by both fake-frame-source and golden-runner$/],
    ['a marker listed twice', registry({ ...FAKE, markers: ['FACEBREAK_FAKE_FRAME_SOURCE', 'FACEBREAK_FAKE_FRAME_SOURCE'] }), /lists "FACEBREAK_FAKE_FRAME_SOURCE" twice/],
    ['empty modules', registry({ ...FAKE, modules: [] }), /^surfaces\.json: surface fake-frame-source: modules must be a non-empty list/],
    ['a module outside src/testing', registry({ ...FAKE, modules: ['../app.tsx'] }), /must be a path relative to src\/testing/],
    ['a kind outside the enum', registry({ ...FAKE, kind: 'native' }), /^surfaces\.json: surface fake-frame-source: kind must be code or data/],
    ['a non-boolean native', registry({ ...FAKE, native: 'yes' }), /^surfaces\.json: surface fake-frame-source: native must be true or false$/],
    ['a missing spec', registry({ ...FAKE, spec: '' }), /spec must be/],
    ['a missing requirement', registry({ ...FAKE, requirement: undefined }), /requirement must be/],
    ['an unknown field', registry({ ...FAKE, owner: 'me' }), /unknown field\(s\) owner/],
    ['entries not sorted by name', registry(RUNNER, FAKE), /^surfaces\.json: surfaces must be sorted by name \(fake-frame-source comes after golden-runner\)$/],
  ])('rejects %s', (_label, value, message) => {
    expect(problem(value)).toMatch(message);
  });
});

const REG: SurfaceRegistry = parseSurfaceRegistry(
  registry(FAKE, RUNNER, { name: 'test-asset-maps', spec: '001-test-ci-foundation', requirement: 'FR-006', kind: 'code', markers: ['FACEBREAK_TEST_ASSET_MAP'], modules: ['fixtures.generated.ts', 'models.generated.ts'] }),
);

const MODULES: SourceModule[] = [
  { path: 'fake-frame-source.ts', source: "const SENTINEL = 'FACEBREAK_FAKE_FRAME_SOURCE';" },
  { path: 'fake-frame-source.test.ts', source: 'test' },
  { path: 'fixture-assets.ts', source: '' },
  { path: 'golden-runner.ts', source: "export const GOLDEN_RUNNER_MARKER = 'FACEBREAK_GOLDEN_RUNNER';" },
  { path: 'golden-runner.test.tsx', source: 'test' },
  { path: 'fixtures.generated.ts', source: "export const TEST_ASSET_MAP_MARKER = 'FACEBREAK_TEST_ASSET_MAP';" },
  { path: 'models.generated.ts', source: "export const TEST_ASSET_MAP_MARKER = 'FACEBREAK_TEST_ASSET_MAP';" },
];

describe('coverageFindings', () => {
  it('passes when every module is covered once and every marker is in its source', () => {
    expect(coverageFindings(REG, MODULES)).toEqual([]);
  });

  it('ignores *.test.ts and *.test.tsx files', () => {
    expect(coverageFindings(REG, [...MODULES, { path: 'other.test.ts', source: '' }])).toEqual([]);
  });

  it('fails on a module covered by no entry, pointing to the README procedure', () => {
    const findings = coverageFindings(REG, [...MODULES, { path: 'new-fake.ts', source: '' }]);
    expect(findings.map((f) => f.message)).toEqual([
      'src/testing/new-fake.ts is not registered: add it to an entry in scripts/verify/release-guard/surfaces.json (see README.md)',
    ]);
    expect(findings[0]?.kind).toBe('unregistered');
  });

  it('fails on a module covered by two entries', () => {
    const twice = parseSurfaceRegistry(registry(FAKE, { ...RUNNER, modules: ['golden-runner.ts', 'fixture-assets.ts'] }));
    const findings = coverageFindings(twice, MODULES.filter((m) => !m.path.includes('generated')));
    expect(findings.map((f) => f.kind)).toEqual(['registered-twice']);
    expect(findings[0]?.message).toContain('src/testing/fixture-assets.ts is registered by more than one surface (fake-frame-source, golden-runner)');
  });

  it('covers a folder with an entry ending in /', () => {
    const folder = parseSurfaceRegistry(registry({ ...FAKE, name: 'locales', kind: 'data', markers: ['FACEBREAK_PSEUDO_LOCALE'], modules: ['locales/'] }));
    const modules = [
      { path: 'locales/en-XA.json', source: '{"marker":"FACEBREAK_PSEUDO_LOCALE"}' },
      { path: 'locales/ar-XB.json', source: '{}' },
    ];
    expect(coverageFindings(folder, modules)).toEqual([]);
    expect(coverageFindings(folder, [])).toEqual(expect.arrayContaining([expect.objectContaining({ kind: 'stale', module: 'locales/' })]));
  });

  it('fails on a stale entry whose module does not exist', () => {
    const findings = coverageFindings(REG, MODULES.filter((m) => m.path !== 'fixture-assets.ts'));
    expect(findings.map((f) => f.message)).toEqual([
      'surface fake-frame-source lists src/testing/fixture-assets.ts, which does not exist: remove it from the registry',
    ]);
  });

  it('fails on a marker that is in none of its modules', () => {
    const never = parseSurfaceRegistry(registry({ ...FAKE, markers: ['FACEBREAK_FAKE_FRAME_SOURCE', 'FACEBREAK_NEVER_USED'] }, RUNNER));
    const findings = coverageFindings(never, MODULES.filter((m) => !m.path.includes('generated')));
    expect(findings.map((f) => f.message)).toEqual(['surface fake-frame-source: marker FACEBREAK_NEVER_USED is not in any of its modules']);
  });

  it('does not accept a marker found only in another surface module', () => {
    const elsewhere = parseSurfaceRegistry(registry({ ...FAKE, markers: ['FACEBREAK_GOLDEN_RUNNER_X'] }, { ...RUNNER, markers: ['FACEBREAK_OTHER_MARK'] }));
    const modules = [
      { path: 'fake-frame-source.ts', source: '' },
      { path: 'fixture-assets.ts', source: '' },
      { path: 'golden-runner.ts', source: 'FACEBREAK_GOLDEN_RUNNER_X FACEBREAK_OTHER_MARK' },
    ];
    expect(coverageFindings(elsewhere, modules).map((f) => f.kind)).toEqual(['marker-not-in-source']);
  });
});

const bytes = (text: string) => Uint8Array.from(text, (c) => c.charCodeAt(0));

describe('markerFindings', () => {
  const allMarkers: BundleFile = { path: 'index.hbc', bytes: bytes('..FACEBREAK_FAKE_FRAME_SOURCE..FACEBREAK_GOLDEN_RUNNER..FACEBREAK_TEST_ASSET_MAP..') };

  it('test mode passes when every marker is in the bundle', () => {
    expect(markerFindings(REG, [allMarkers], 'test', 'android')).toEqual([]);
  });

  it('test mode fails for a marker missing from the platform bundle', () => {
    const partial: BundleFile = { path: 'index.hbc', bytes: bytes('FACEBREAK_FAKE_FRAME_SOURCE FACEBREAK_TEST_ASSET_MAP') };
    expect(markerFindings(REG, [partial], 'test', 'ios').map((f) => f.message)).toEqual([
      'surface golden-runner: marker FACEBREAK_GOLDEN_RUNNER is missing from the ios test bundle (a marker that is never present proves nothing)',
    ]);
  });

  it('production mode passes a clean bundle', () => {
    expect(markerFindings(REG, [{ path: 'a.hbc', bytes: bytes('clean') }], 'production')).toEqual([]);
  });

  it('production mode fails for each file with a marker, naming surface, spec, requirement and file', () => {
    const findings = markerFindings(REG, [{ path: 'artifacts/x/android/index.hbc', bytes: bytes('xxFACEBREAK_GOLDEN_RUNNERyy') }], 'production');
    expect(findings.map((f) => f.message)).toEqual([
      'surface golden-runner (001-test-ci-foundation FR-010): marker FACEBREAK_GOLDEN_RUNNER found in production bundle artifacts/x/android/index.hbc',
    ]);
    expect(findings[0]).toMatchObject({ kind: 'found-in-production', surface: 'golden-runner', file: 'artifacts/x/android/index.hbc' });
  });
});

describe('containsBytes', () => {
  it('finds a needle at the start, middle and end, and not a partial match', () => {
    expect(containsBytes(bytes('abc'), bytes('ab'))).toBe(true);
    expect(containsBytes(bytes('xabcx'), bytes('abc'))).toBe(true);
    expect(containsBytes(bytes('xxabc'), bytes('abc'))).toBe(true);
    expect(containsBytes(bytes('xxab'), bytes('abc'))).toBe(false);
    expect(containsBytes(bytes('aab'), bytes('ab'))).toBe(true);
  });
});
