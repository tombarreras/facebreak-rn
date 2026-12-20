// The licenses verify check (007 contracts/licenses-build.md § Verify check; T076).
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { CHECKS, checksForJob } from '@facebreak/core';

import { fakeContext } from '../test-support/fake-context.ts';
import { RUNNERS } from './index.ts';
import { licenceOffenders, licenses } from './licenses.ts';

describe('licenses check', () => {
  let root: string;
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'facebreak-licenses-'));
  });
  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  it('runs the js-only generator and passes when it exits 0', async () => {
    const ctx = fakeContext({ id: 'licenses', repoRoot: root });
    expect(await licenses(ctx)).toEqual({ status: 'pass' });
    expect(ctx.commands).toHaveLength(1);
    expect(ctx.commands[0]?.command).toBe(process.execPath);
    expect(ctx.commands[0]?.args.slice(1)).toEqual(['--platform', 'js-only']);
    expect(ctx.commands[0]?.args[0]?.replace(/\\/g, '/')).toMatch(/scripts\/licenses\/generate\.ts$/);
  });

  it('fails naming the offender', async () => {
    const output = 'Licence check failed (no identifiable licence or licence text): closed@0.1.0, other@1.0.0\n  - closed@0.1.0\n  - other@1.0.0\n';
    const ctx = fakeContext({ id: 'licenses', repoRoot: root, answer: () => ({ exitCode: 1, output }) });
    const outcome = await licenses(ctx);
    expect(outcome.status).toBe('fail');
    expect(outcome.reason).toBe('no identifiable licence or attribution: closed@0.1.0 (and 1 more)');
    expect(outcome.details).toEqual(['closed@0.1.0', 'other@1.0.0']);
  });

  it('fails with the exit reason when no offender is listed', async () => {
    const ctx = fakeContext({ id: 'licenses', repoRoot: root, answer: () => ({ exitCode: 1, output: 'boom' }) });
    expect(await licenses(ctx)).toEqual({ status: 'fail', reason: 'licence generator exited with code 1' });
  });

  it('parses offender lines', () => {
    expect(licenceOffenders('x\n  - a\r\n  - assets/images/x.png: no attribution\n')).toEqual(['a', 'assets/images/x.png: no attribution']);
  });

  it('is registered, runs in verify:fast and in the CI static job', () => {
    expect(RUNNERS.licenses).toBe(licenses);
    expect(CHECKS.find((c) => c.id === 'licenses')?.modes).toEqual(['fast', 'full']);
    expect(checksForJob('static').map((c) => c.id)).toContain('licenses');
  });
});
