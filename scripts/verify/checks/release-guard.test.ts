import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import { fakeContext } from '../test-support/fake-context.ts';
import { releaseGuard, scanExport, SENTINEL } from './release-guard.ts';

const committedSynthetic = resolve(__dirname, '..', '..', '..', 'fixtures', 'synthetic');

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
  });
  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  /** A fake `expo export` that writes the given files into the --output-dir. */
  function exporter(files: Record<string, string | Buffer>, exitCode = 0) {
    return fakeContext({
      id: 'release-guard',
      repoRoot: root,
      answer: ({ args }) => {
        const out = args[args.indexOf('--output-dir') + 1] ?? '';
        for (const [name, content] of Object.entries(files)) {
          const path = join(out, name);
          mkdirSync(join(path, '..'), { recursive: true });
          writeFileSync(path, content);
        }
        return { exitCode, output: exitCode === 0 ? 'Exported' : 'Error: Unable to resolve module', tail: 'Error: Unable to resolve module' };
      },
    });
  }

  it('fails when a bundle contains the sentinel, naming the bundle path', async () => {
    const ctx = exporter({ '_expo/static/js/android/index-abc.hbc': `xx${SENTINEL}yy`, '_expo/static/js/ios/index-def.hbc': 'clean' });
    const outcome = await releaseGuard(ctx);
    expect(outcome.status).toBe('fail');
    expect(outcome.reason).toContain(SENTINEL);
    expect(outcome.reason).toContain('artifacts/release-guard/export/_expo/static/js/android/index-abc.hbc');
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
  });

  it('passes a clean export and runs expo export for both platforms with APP_VARIANT=production', async () => {
    const ctx = exporter({ '_expo/static/js/android/index.hbc': 'clean', '_expo/static/js/ios/index.hbc': 'clean', 'assets/icon': 'icon' });
    const outcome = await releaseGuard(ctx);
    expect(outcome).toMatchObject({ status: 'pass' });
    const [call] = ctx.commands;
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
});
