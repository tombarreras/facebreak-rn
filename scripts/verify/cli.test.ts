import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { parseVerifyArgs, UsageError } from './cli.ts';
import { runVerify } from './harness.ts';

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
