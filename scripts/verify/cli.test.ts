import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { VerifyRun } from '@facebreak/core';
import { CHECK_IDS, CHECKS } from '@facebreak/core';

import { parseVerifyArgs, UsageError } from './cli.ts';
import { runVerify } from './harness.ts';
import type { CheckRunner, RunnerRegistry } from './types.ts';

const passing: CheckRunner = () => Promise.resolve({ status: 'pass' });
const allPassing = (): RunnerRegistry => Object.fromEntries(CHECK_IDS.map((id) => [id, passing]));

describe('parseVerifyArgs', () => {
  it('defaults to full mode', () => {
    expect(parseVerifyArgs([])).toEqual({ mode: 'full', help: false });
  });

  it('parses --fast', () => {
    expect(parseVerifyArgs(['--fast']).mode).toBe('fast');
  });

  it('parses --only a,b', () => {
    expect(parseVerifyArgs(['--only', 'typecheck,lint']).only).toEqual(['typecheck', 'lint']);
    expect(parseVerifyArgs(['--only=unit']).only).toEqual(['unit']);
  });

  it('parses --platform ios', () => {
    expect(parseVerifyArgs(['--platform', 'ios']).platform).toBe('ios');
  });

  it.each([
    [['--platform', 'windows']],
    [['--only', ',']],
    [['--only']],
    [['--colour']],
    [['extra']],
  ])('rejects %j with a UsageError', (argv) => {
    expect(() => parseVerifyArgs(argv)).toThrow(UsageError);
  });
});

describe('verify command with bad arguments', () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'facebreak-cli-'));
  });
  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it.each([[['--platform', 'windows']], [['--bogus']], [['--only', 'compile']]])(
    'exits with code 2 and prints the usage for %j',
    async (argv) => {
      const errors: string[] = [];
      const code = await runVerify({
        argv,
        repoRoot: dir,
        runners: {},
        detectHost: () => ({ os: 'linux', iosAvailable: false, androidAvailable: false }),
        write: () => undefined,
        writeError: (text) => errors.push(text),
      });
      expect(code).toBe(2);
      expect(errors.join('')).toContain('Usage:');
    },
  );
});

describe('--job (009 contracts/verify-cli-amendments.md)', () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'facebreak-job-'));
  });
  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  async function verify(argv: string[], runners: RunnerRegistry = allPassing()) {
    let out = '';
    const code = await runVerify({
      argv,
      repoRoot: dir,
      runners,
      detectHost: () => ({ os: 'linux', iosAvailable: false, androidAvailable: true }),
      env: {},
      write: (text) => {
        out += text;
      },
      writeError: (text) => {
        out += text;
      },
    });
    const summaryPath = join(dir, 'artifacts', 'verify', 'summary.json');
    const summary = existsSync(summaryPath) ? (JSON.parse(readFileSync(summaryPath, 'utf8')) as VerifyRun) : undefined;
    return { code, out, summary };
  }

  it('parses --job', () => {
    expect(parseVerifyArgs(['--job', 'android-build']).job).toBe('android-build');
  });

  it('--job together with --only is a usage error', async () => {
    expect(() => parseVerifyArgs(['--job', 'static', '--only', 'unit'])).toThrow(/--job cannot be combined with --only/);
    const { code, out } = await verify(['--job', 'static', '--only', 'unit']);
    expect(code).toBe(2);
    expect(out).toContain('Usage:');
  });

  it('an unknown job is a usage error listing the valid jobs', async () => {
    const { code, out } = await verify(['--job', 'android-emulator']);
    expect(code).toBe(2);
    expect(out).toContain('valid jobs: static, android-build, android, android-16kb, ios');
  });

  it('--job android-build runs that job in full mode with the android platform', async () => {
    const { code, summary } = await verify(['--job', 'android-build']);
    expect(code).toBe(0);
    expect(summary?.mode).toBe('full');
    expect(summary?.job).toBe('android-build');
    expect(summary?.platform).toBe('android');
    expect(summary?.gate).toBe(false);
    expect(summary?.checks.map((c) => c.id)).toEqual(CHECKS.filter((c) => c.ciJob === 'android-build').map((c) => c.id));
  });

  it('a dependency in another job is satisfied when its output exists', async () => {
    const apk = join(dir, 'artifacts', 'build', 'android', 'app-test.apk');
    mkdirSync(join(apk, '..'), { recursive: true });
    writeFileSync(apk, 'apk');
    const { summary } = await verify(['--job', 'android']);
    expect(summary?.checks.map((c) => [c.id, c.status])).toEqual([
      ['golden-android', 'pass'],
      ['golden-still-android', 'pass'],
      ['golden-share-android', 'pass'],
      ['e2e-android', 'pass'],
    ]);
  });

  it('a dependency in another job without its output makes the check not-run with the reason', async () => {
    const { code, summary } = await verify(['--job', 'android']);
    expect(code).toBe(0);
    const e2e = summary?.checks.find((c) => c.id === 'e2e-android');
    expect(e2e?.status).toBe('not-run');
    expect(e2e?.reason).toBe('build-android (CI job android-build) output artifacts/build/android/app-test.apk not found');
  });
});
