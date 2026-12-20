import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import { fakeContext } from '../test-support/fake-context.ts';
import type { ReleaseGuardReport } from './release-guard.ts';
import { releaseGuard, scanExport, SENTINEL } from './release-guard.ts';

const repoRoot = resolve(__dirname, '..', '..', '..');
const committedSynthetic = join(repoRoot, 'fixtures', 'synthetic');
const committedRegistry = join(repoRoot, 'scripts', 'verify', 'release-guard', 'surfaces.json');

const MARKERS = [
  'FACEBREAK_FAKE_CAMERA_ENV',
  'FACEBREAK_FAKE_FRAME_SOURCE',
  'FACEBREAK_FAKE_PREVIEW',
  'FACEBREAK_FAKE_REVIEW',
  'FACEBREAK_FAKE_STORE',
  'FACEBREAK_FAKE_STORE_CONTROLS',
  'FACEBREAK_GOLDEN_RUNNER',
  'FACEBREAK_RECORDING_SHARE_TARGET',
  'FACEBREAK_REVIEW_TEST_CONTROLS',
  'FACEBREAK_SCRIPTED_IMAGE_SOURCE',
  'FACEBREAK_STILL_TEST_CONTROLS',
  'FACEBREAK_TEST_ASSET_MAP',
  'FACEBREAK_TEST_CATALOGUE',
  'FACEBREAK_TEST_DIAGNOSTICS',
  'FACEBREAK_TEST_LOCALE',
  // 008: the pseudo-locales surface (contracts/platform-and-ui.md; research A-33: the tags themselves are not markers).
  'FACEBREAK_PSEUDO_LOCALE',
];
/**
 * The 002 to 007 surfaces (contracts/test-launch.md): module and marker. 006 replaced 003's
 * test-entitlement surface with fake-store (006 research A-15): a design change, not a weakened check.
 * 007 adds fake-review (FR-075).
 */
const LIVE_SURFACE_MODULES: Record<string, string> = {
  'fake-camera-environment.ts': 'FACEBREAK_FAKE_CAMERA_ENV',
  'fake-preview.tsx': 'FACEBREAK_FAKE_PREVIEW',
  'fake-store.ts': 'FACEBREAK_FAKE_STORE',
  'fake-store-controls.tsx': 'FACEBREAK_FAKE_STORE_CONTROLS',
  'fake-review.ts': 'FACEBREAK_FAKE_REVIEW',
  'review-test-controls.tsx': 'FACEBREAK_REVIEW_TEST_CONTROLS',
  'recording-share-target.ts': 'FACEBREAK_RECORDING_SHARE_TARGET',
  'scripted-image-source.ts': 'FACEBREAK_SCRIPTED_IMAGE_SOURCE',
  'still-test-controls.tsx': 'FACEBREAK_STILL_TEST_CONTROLS',
  'test-catalogue.ts': 'FACEBREAK_TEST_CATALOGUE',
  'test-diagnostics.tsx': 'FACEBREAK_TEST_DIAGNOSTICS',
  'test-locale.ts': 'FACEBREAK_TEST_LOCALE',
};
/** A test-variant bundle that contains every marker. */
const TEST_BUNDLE = `bundle ${MARKERS.join(' ')}`;

describe('release-guard', () => {
  let root: string;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'facebreak-guard-'));

    mkdirSync(join(root, 'fixtures', 'synthetic'), { recursive: true });
    writeFileSync(join(root, 'fixtures', 'synthetic', 'gradient.png'), readFileSync(join(committedSynthetic, 'gradient.png')));
    writeFileSync(
      join(root, 'fixtures', 'synthetic', 'synthetic.json'),
      JSON.stringify({ version: 1, fixtures: [{ id: 'synthetic/gradient', frames: ['gradient.png'] }] }),
    );
    // The committed registry and src/testing/ modules that satisfy it.
    mkdirSync(join(root, 'scripts', 'verify', 'release-guard'), { recursive: true });
    writeFileSync(join(root, 'scripts', 'verify', 'release-guard', 'surfaces.json'), readFileSync(committedRegistry));
    mkdirSync(join(root, 'src', 'testing'), { recursive: true });
    writeFileSync(join(root, 'src', 'testing', 'fake-frame-source.ts'), "const SENTINEL = 'FACEBREAK_FAKE_FRAME_SOURCE';");
    writeFileSync(join(root, 'src', 'testing', 'fake-frame-source.test.ts'), 'test');
    writeFileSync(join(root, 'src', 'testing', 'fixture-assets.ts'), 'export {};');
    writeFileSync(join(root, 'src', 'testing', 'golden-runner.ts'), "export const GOLDEN_RUNNER_MARKER = 'FACEBREAK_GOLDEN_RUNNER';");
    for (const [module, marker] of Object.entries(LIVE_SURFACE_MODULES)) {
      writeFileSync(join(root, 'src', 'testing', module), `export const KIND = '${marker}';`);
    }
    // 008: the pseudo-locales module (its marker sits next to the en-XA/ar-XB definitions).
    writeFileSync(join(root, 'src', 'testing', 'pseudo-locales.ts'), "export const KIND = 'FACEBREAK_PSEUDO_LOCALE'; const TAGS = ['en-XA', 'ar-XB'];");
    // 005: the recording-share-target surface's second module (its marker is in the first).
    writeFileSync(join(root, 'src', 'testing', 'share-test-diagnostics.tsx'), 'export {};');
  });
  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  /**
   * A fake `expo export`: the test variant writes a bundle per platform with every marker (or
   * `testFiles`); the production variant writes the given files.
   */
  function exporter(files: Record<string, string | Buffer>, exitCode = 0, testFiles?: Record<string, string>) {
    return fakeContext({
      id: 'release-guard',
      repoRoot: root,
      answer: ({ args, options }) => {
        const out = args[args.indexOf('--output-dir') + 1] ?? '';
        const variant = options.env?.APP_VARIANT;
        const write = variant === 'test' ? (testFiles ?? { '_expo/static/js/android/index.hbc': TEST_BUNDLE, '_expo/static/js/ios/index.hbc': TEST_BUNDLE }) : files;
        if (variant === 'test' || exitCode === 0) {
          for (const [name, content] of Object.entries(write)) {
            const path = join(out, name);
            mkdirSync(join(path, '..'), { recursive: true });
            writeFileSync(path, content);
          }
        }
        const code = variant === 'production' ? exitCode : 0;
        return { exitCode: code, output: code === 0 ? 'Exported' : 'Error: Unable to resolve module', tail: 'Error: Unable to resolve module' };
      },
    });
  }

  const readReport = () => JSON.parse(readFileSync(join(root, 'artifacts', 'verify', 'release-guard', 'report.json'), 'utf8')) as ReleaseGuardReport;

  it('fails when a bundle contains the sentinel, naming the bundle path', async () => {
    const ctx = exporter({ '_expo/static/js/android/index-abc.hbc': `xx${SENTINEL}yy`, '_expo/static/js/ios/index-def.hbc': 'clean' });
    const outcome = await releaseGuard(ctx);
    expect(outcome.status).toBe('fail');
    expect(outcome.reason).toContain(SENTINEL);
    expect(outcome.reason).toContain('artifacts/release-guard/export/_expo/static/js/android/index-abc.hbc');
    expect(outcome.reason).toContain('surface fake-frame-source (001-test-ci-foundation FR-006)');
  });

  it('fails when an exported asset is identical to a fixture file', async () => {
    const ctx = exporter({
      '_expo/static/js/android/index.hbc': 'clean',
      'assets/0123abcd': readFileSync(join(committedSynthetic, 'gradient.png')),
    });
    const outcome = await releaseGuard(ctx);
    expect(outcome.status).toBe('fail');
    expect(outcome.reason).toContain('fixtures/synthetic/gradient.png');
    expect(outcome.reason).toContain('artifacts/release-guard/export/assets/0123abcd');
    expect(readReport().fixturesInProduction).toEqual(['artifacts/release-guard/export/assets/0123abcd']);
  });

  it('passes a clean export and runs expo export for both platforms with APP_VARIANT=production', async () => {
    const ctx = exporter({ '_expo/static/js/android/index.hbc': 'clean', '_expo/static/js/ios/index.hbc': 'clean', 'assets/icon': 'icon' });
    const outcome = await releaseGuard(ctx);
    expect(outcome).toMatchObject({ status: 'pass' });
    const call = ctx.commands.find((c) => c.options.env?.APP_VARIANT === 'production');
    expect(call?.args).toEqual(expect.arrayContaining(['export', '--platform', 'android', 'ios', '--output-dir']));
    expect(call?.options.env?.APP_VARIANT).toBe('production');
  });

  it('fails when the export command fails', async () => {
    const outcome = await releaseGuard(exporter({}, 1));
    expect(outcome.status).toBe('fail');
    expect(outcome.reason).toMatch(/production export exited with code 1/);
  });

  it('fails when the export wrote no bundle', async () => {
    const outcome = await releaseGuard(exporter({ 'assets/icon': 'icon' }));
    expect(outcome.status).toBe('fail');
    expect(outcome.reason).toContain('no bundle');
  });

  it('regenerates the fixture map before exporting', async () => {
    await releaseGuard(exporter({ '_expo/static/js/android/index.hbc': 'clean' }));
    expect(readFileSync(join(root, 'src', 'testing', 'fixtures.generated.ts'), 'utf8')).toContain('synthetic/gradient');
  });

  it('scanExport reports nothing for a missing export directory', () => {
    expect(scanExport(root, join(root, 'nope'), join(root, 'fixtures'))).toEqual([]);
  });

  // 009 contracts/release-guard.md
  describe('registry passes (009)', () => {
    const clean = { '_expo/static/js/android/index.hbc': 'clean', '_expo/static/js/ios/index.hbc': 'clean' };

    it('runs pass 1 before any export and fails fast on a registry problem', async () => {
      writeFileSync(join(root, 'scripts', 'verify', 'release-guard', 'surfaces.json'), JSON.stringify({ version: 1, surfaces: [{ name: 'Bad Name' }] }));
      const ctx = exporter(clean);
      const outcome = await releaseGuard(ctx);
      expect(outcome.status).toBe('fail');
      expect(outcome.reason).toMatch(/^surfaces\.json: /);
      expect(ctx.commands).toEqual([]);
    });

    it('fails fast on an unregistered module, naming it and the README procedure', async () => {
      writeFileSync(join(root, 'src', 'testing', 'new-fake.ts'), 'export {};');
      const ctx = exporter(clean);
      const outcome = await releaseGuard(ctx);
      expect(outcome.reason).toBe(
        'src/testing/new-fake.ts is not registered: add it to an entry in scripts/verify/release-guard/surfaces.json (see README.md)',
      );
      expect(ctx.commands).toEqual([]);
      expect(readReport().unregisteredModules).toEqual(['src/testing/new-fake.ts']);
    });

    it('fails on a stale entry', async () => {
      rmSync(join(root, 'src', 'testing', 'fixture-assets.ts'));
      const outcome = await releaseGuard(exporter(clean));
      expect(outcome.reason).toBe('surface fake-frame-source lists src/testing/fixture-assets.ts, which does not exist: remove it from the registry');
    });

    it('fails when a marker is missing from a platform test bundle', async () => {
      const iosBundle = MARKERS.filter((m) => m !== 'FACEBREAK_GOLDEN_RUNNER').join(' ');
      const testFiles = { '_expo/static/js/android/index.hbc': TEST_BUNDLE, '_expo/static/js/ios/index.hbc': iosBundle };
      const ctx = exporter(clean, 0, testFiles);
      const outcome = await releaseGuard(ctx);
      expect(outcome.status).toBe('fail');
      expect(outcome.reason).toBe(
        'surface golden-runner: marker FACEBREAK_GOLDEN_RUNNER is missing from the ios test bundle (a marker that is never present proves nothing)',
      );
      const testCall = ctx.commands.find((c) => c.options.env?.APP_VARIANT === 'test');
      expect(testCall?.args).toEqual(expect.arrayContaining(['export', '--platform', 'android', 'ios']));
      expect(readReport().surfaces.find((s) => s.name === 'golden-runner')?.testBundle).toEqual({ android: 'pass', ios: 'fail' });
    });

    it('writes the report in the contract shape with one log line per surface', async () => {
      const outcome = await releaseGuard(exporter(clean));
      expect(outcome.status).toBe('pass');
      expect(outcome.details).toContain('artifacts/verify/release-guard/report.json');
      const report = readReport();
      expect(report.surfaces.map((s) => s.name)).toEqual([
        'fake-camera-environment',
        'fake-frame-source',
        'fake-preview',
        'fake-review',
        'fake-store',
        'golden-runner',
        'pseudo-locales',
        'recording-share-target',
        'scripted-image-source',
        'still-test-controls',
        'test-asset-maps',
        'test-catalogue',
        'test-diagnostics',
        'test-locale',
      ]);
      expect(report.surfaces.find((s) => s.name === 'fake-frame-source')).toEqual({
        name: 'fake-frame-source',
        spec: '001-test-ci-foundation',
        requirement: 'FR-006',
        markers: ['FACEBREAK_FAKE_FRAME_SOURCE'],
        coverage: 'pass',
        testBundle: { android: 'pass', ios: 'pass' },
        productionBundle: { android: 'pass', ios: 'pass' },
      });
      expect(report).toMatchObject({ unregisteredModules: [], fixturesInProduction: [], native: 'not-applicable' });
      const log = readFileSync(join(root, 'artifacts', 'verify', 'release-guard.log'), 'utf8');
      expect(log).toContain('[release-guard] golden-runner: coverage pass, test pass, production clean');
      // One line per surface (fake-store has two markers, so this is not MARKERS.length).
      expect(log.match(/: coverage pass, test pass, production clean/g)).toHaveLength(report.surfaces.length);
      expect(report.surfaces).toHaveLength(14);
    });

    // 007 contracts/test-launch.md § New test-only surface (T103; FR-075).
    it('registers fake-review with both markers, required in both test bundles and absent from production', async () => {
      const outcome = await releaseGuard(exporter(clean));
      expect(outcome.status).toBe('pass');
      expect(readReport().surfaces.find((s) => s.name === 'fake-review')).toEqual({
        name: 'fake-review',
        spec: '007-settings-privacy-licenses',
        requirement: 'FR-075',
        markers: ['FACEBREAK_FAKE_REVIEW', 'FACEBREAK_REVIEW_TEST_CONTROLS'],
        coverage: 'pass',
        testBundle: { android: 'pass', ios: 'pass' },
        productionBundle: { android: 'pass', ios: 'pass' },
      });
    });

    // 008 FR-032: pseudo-locales are test-only; any of the three markers in production fails.
    it.each(['FACEBREAK_PSEUDO_LOCALE'])('fails the pseudo-locales surface when %s reaches a production bundle', async (marker) => {
      const outcome = await releaseGuard(exporter({ '_expo/static/js/android/index.hbc': 'clean', '_expo/static/js/ios/index.hbc': `x ${marker} y` }));
      expect(outcome.status).toBe('fail');
      expect(outcome.reason).toContain('surface pseudo-locales (008-localization FR-032)');
      expect(readReport().surfaces.find((s) => s.name === 'pseudo-locales')?.productionBundle).toEqual({ android: 'pass', ios: 'fail' });
    });

    it.each(['FACEBREAK_FAKE_REVIEW', 'FACEBREAK_REVIEW_TEST_CONTROLS'])('fails when %s reaches a production bundle', async (marker) => {
      const outcome = await releaseGuard(exporter({ '_expo/static/js/android/index.hbc': `x ${marker} y`, '_expo/static/js/ios/index.hbc': 'clean' }));
      expect(outcome.status).toBe('fail');
      expect(outcome.reason).toContain('surface fake-review (007-settings-privacy-licenses FR-075)');
      expect(readReport().surfaces.find((s) => s.name === 'fake-review')?.productionBundle).toEqual({ android: 'fail', ios: 'pass' });
    });

    // 006 contracts/test-launch.md § Test-only surfaces (FR-031 to FR-033, SC-007).
    it('registers fake-store with both markers, required in both test bundles and absent from production', async () => {
      const outcome = await releaseGuard(exporter(clean));
      expect(outcome.status).toBe('pass');
      expect(readReport().surfaces.find((s) => s.name === 'fake-store')).toEqual({
        name: 'fake-store',
        spec: '006-premium-purchase-restore',
        requirement: 'FR-031, FR-032, FR-033',
        markers: ['FACEBREAK_FAKE_STORE', 'FACEBREAK_FAKE_STORE_CONTROLS'],
        coverage: 'pass',
        testBundle: { android: 'pass', ios: 'pass' },
        productionBundle: { android: 'pass', ios: 'pass' },
      });
      expect(readReport().surfaces.map((s) => s.name)).not.toContain('test-entitlement');
    });

    it('fails when the fake store controls reach a production bundle', async () => {
      const outcome = await releaseGuard(exporter({ '_expo/static/js/android/index.hbc': 'clean', '_expo/static/js/ios/index.hbc': 'x FACEBREAK_FAKE_STORE_CONTROLS y' }));
      expect(outcome.status).toBe('fail');
      expect(outcome.reason).toContain('surface fake-store (006-premium-purchase-restore FR-031, FR-032, FR-033)');
      expect(readReport().surfaces.find((s) => s.name === 'fake-store')?.productionBundle).toEqual({ android: 'pass', ios: 'fail' });
    });

    it('fails when the fake store is missing from a test bundle', async () => {
      const testFiles = { '_expo/static/js/android/index.hbc': TEST_BUNDLE, '_expo/static/js/ios/index.hbc': MARKERS.filter((m) => !m.startsWith('FACEBREAK_FAKE_STORE')).join(' ') };
      const outcome = await releaseGuard(exporter(clean, 0, testFiles));
      expect(outcome.status).toBe('fail');
      expect(outcome.reason).toContain('surface fake-store: marker FACEBREAK_FAKE_STORE is missing from the ios test bundle');
    });

    it('names surface, spec, requirement and file for a marker found in production, with the count of further problems', async () => {
      const outcome = await releaseGuard(exporter({ '_expo/static/js/android/index.hbc': 'FACEBREAK_GOLDEN_RUNNER FACEBREAK_TEST_ASSET_MAP', '_expo/static/js/ios/index.hbc': 'clean' }));
      expect(outcome.reason).toBe(
        'surface golden-runner (001-test-ci-foundation FR-010): marker FACEBREAK_GOLDEN_RUNNER found in production bundle artifacts/release-guard/export/_expo/static/js/android/index.hbc (+1 more)',
      );
      expect(readReport().surfaces.find((s) => s.name === 'golden-runner')?.productionBundle).toEqual({ android: 'fail', ios: 'pass' });
    });

    it('reports a native surface with no release package as not-run, never pass', async () => {
      const registry = JSON.parse(readFileSync(committedRegistry, 'utf8')) as { surfaces: Record<string, unknown>[] };
      const index = registry.surfaces.findIndex((s) => s.name === 'fake-frame-source');
      registry.surfaces[index] = { ...registry.surfaces[index], native: true };
      writeFileSync(join(root, 'scripts', 'verify', 'release-guard', 'surfaces.json'), JSON.stringify(registry));
      const outcome = await releaseGuard(exporter(clean));
      expect(outcome.status).toBe('not-run');
      expect(outcome.reason).toContain('native surface(s) fake-frame-source: no release package');
      expect(readReport().native).toBe('not-run');
    });

    it('still runs the 001 fixture-byte check', async () => {
      await releaseGuard(exporter({ ...clean, 'assets/x': readFileSync(join(committedSynthetic, 'gradient.png')) }));
      expect(existsSync(join(root, 'artifacts', 'verify', 'release-guard', 'report.json'))).toBe(true);
      expect(readReport().fixturesInProduction).toHaveLength(1);
    });
  });
});
