import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { CheckId, VerifyRun } from '@facebreak/core';
import { CHECK_IDS, exitCodeFor, validateVerifyRun } from '@facebreak/core';

import { REASON_IOS_REQUIRED_IN_CI, REASON_NOT_IMPLEMENTED, runVerify } from './harness.ts';
import type { HostDetails } from './host.ts';
import type { CheckRunner, RunnerRegistry } from './types.ts';

const linux: HostDetails = { os: 'linux', iosAvailable: false, androidAvailable: true };
const mac: HostDetails = { os: 'macos', iosAvailable: true, androidAvailable: true };

const passing: CheckRunner = (ctx) => {
  ctx.log(`${ctx.id} output\n`);
  return Promise.resolve({ status: 'pass' });
};

function allPassing(): RunnerRegistry {
  return Object.fromEntries(CHECK_IDS.map((id) => [id, passing]));
}

describe('verify harness', () => {
  let repoRoot: string;
  let output: string;

  beforeEach(() => {
    repoRoot = mkdtempSync(join(tmpdir(), 'facebreak-harness-'));
    output = '';
  });
  afterEach(() => {
    rmSync(repoRoot, { recursive: true, force: true });
  });

  async function verify(argv: string[], runners: RunnerRegistry, host: HostDetails = linux) {
    const code = await runVerify({
      argv,
      repoRoot,
      runners,
      detectHost: () => host,
      env: {},
      write: (text) => {
        output += text;
      },
      writeError: (text) => {
        output += text;
      },
    });
    const summaryPath = join(repoRoot, 'artifacts', 'verify', 'summary.json');
    const summary = existsSync(summaryPath) ? (JSON.parse(readFileSync(summaryPath, 'utf8')) as VerifyRun) : undefined;
    return { code, summary };
  }

  function status(summary: VerifyRun | undefined, id: CheckId) {
    return summary?.checks.find((c) => c.id === id);
  }

  it('runs every independent check after an early failure', async () => {
    const ran: string[] = [];
    const runners: RunnerRegistry = {
      typecheck: () => {
        ran.push('typecheck');
        return Promise.resolve({ status: 'fail', reason: 'TS2322' });
      },
      lint: () => {
        ran.push('lint');
        return Promise.resolve({ status: 'pass' });
      },
      'core-boundary': () => {
        ran.push('core-boundary');
        return Promise.resolve({ status: 'pass' });
      },
      unit: () => {
        ran.push('unit');
        return Promise.resolve({ status: 'pass' });
      },
    };
    const { code, summary } = await verify(['--only', 'typecheck,lint,core-boundary,unit'], runners);
    expect(ran).toEqual(['typecheck', 'lint', 'core-boundary', 'unit']);
    expect(code).toBe(1);
    expect(status(summary, 'typecheck')).toMatchObject({ status: 'fail', reason: 'TS2322' });
    expect(status(summary, 'lint')?.status).toBe('pass');
    expect(output).toContain('NOT A COMPLETION GATE');
  });

  it("writes each check's output to artifacts/verify/<id>.log and lists it in details", async () => {
    const { summary } = await verify(['--only', 'typecheck,lint'], allPassing());
    const log = readFileSync(join(repoRoot, 'artifacts', 'verify', 'lint.log'), 'utf8');
    expect(log).toContain('lint output');
    expect(status(summary, 'lint')?.details).toContain('artifacts/verify/lint.log');
  });

  it('writes a summary.json that validates as a VerifyRun', async () => {
    const { summary } = await verify(['--fast'], allPassing());
    expect(validateVerifyRun(summary)).toEqual([]);
    expect(summary?.mode).toBe('fast');
    expect(summary?.checks.map((c) => c.id)).toEqual(CHECK_IDS);
  });

  it('reports a check with no registered runner as fail (not implemented)', async () => {
    const { code, summary } = await verify(['--only', 'unit,secrets'], { unit: passing });
    expect(status(summary, 'secrets')).toMatchObject({ status: 'fail', reason: REASON_NOT_IMPLEMENTED });
    expect(code).toBe(1);
  });

  it('turns a runner that throws into a fail, not a crash', async () => {
    const { code, summary } = await verify(['--only', 'lint,unit'], {
      lint: () => Promise.reject(new Error('boom')),
      unit: passing,
    });
    expect(code).toBe(1);
    expect(status(summary, 'lint')).toMatchObject({ status: 'fail', reason: 'runner crashed: boom' });
    expect(status(summary, 'unit')?.status).toBe('pass');
  });

  it('returns exit code 2 when the harness itself crashes', async () => {
    const code = await runVerify({
      argv: [],
      repoRoot,
      runners: {},
      detectHost: () => {
        throw new Error('no host');
      },
      write: () => undefined,
      writeError: (text) => {
        output += text;
      },
    });
    expect(code).toBe(2);
    expect(output).toContain('harness crashed');
  });

  it('uses exitCodeFor as the process exit code', async () => {
    const { code, summary } = await verify([], allPassing(), mac);
    expect(summary).toBeDefined();
    expect(code).toBe(exitCodeFor(summary?.checks ?? []));
    expect(code).toBe(0);
    expect(output).toContain('RESULT: PASS');
    expect(output).not.toContain('NOT A COMPLETION GATE');
  });

  it('treats flaky as passing the exit code', async () => {
    const { code } = await verify(['--only', 'e2e-android'], {
      'e2e-android': () => Promise.resolve({ status: 'flaky', reason: 'smoke.yaml passed on retry 2/2', attempts: 2 }),
    });
    expect(code).toBe(0);
  });

  it('blocks a dependent check without running it when its prerequisite failed', async () => {
    let e2eRan = false;
    const { summary } = await verify(['--only', 'build-android,e2e-android'], {
      'build-android': () => Promise.resolve({ status: 'fail', reason: 'gradle failed' }),
      'e2e-android': () => {
        e2eRan = true;
        return Promise.resolve({ status: 'pass' });
      },
    });
    expect(e2eRan).toBe(false);
    expect(status(summary, 'e2e-android')).toMatchObject({ status: 'fail', blockedBy: 'build-android' });
  });

  it('reports iOS checks as not-run on a host without iOS, never pass', async () => {
    const { summary } = await verify([], allPassing(), linux);
    for (const id of ['build-ios', 'golden-ios', 'e2e-ios'] as const) {
      expect(status(summary, id)).toMatchObject({ status: 'not-run', reason: 'iOS unavailable on this host' });
    }
  });

  it('fails the iOS checks, never not-run, when CI asks for --platform ios on a host without iOS', async () => {
    const code = await runVerify({
      argv: ['--only', 'build-ios,golden-ios,e2e-ios', '--platform', 'ios'],
      repoRoot,
      runners: allPassing(),
      detectHost: () => linux,
      env: { CI: 'true' },
      write: () => undefined,
      writeError: () => undefined,
    });
    const summary = JSON.parse(readFileSync(join(repoRoot, 'artifacts', 'verify', 'summary.json'), 'utf8')) as VerifyRun;
    expect(code).toBe(1);
    expect(status(summary, 'build-ios')).toMatchObject({ status: 'fail', reason: REASON_IOS_REQUIRED_IN_CI });
    // golden-ios and e2e-ios depend on build-ios, so they are reported as blocked by it.
    for (const id of ['golden-ios', 'e2e-ios'] as const) expect(status(summary, id)?.status).toBe('fail');
    expect(summary.checks.some((c) => c.status === 'not-run' || c.status === 'pass')).toBe(false);
    expect(validateVerifyRun(summary)).toEqual([]);
  });

  it('keeps iOS checks not-run locally with --platform ios on a host without iOS', async () => {
    const { code, summary } = await verify(['--only', 'build-ios', '--platform', 'ios'], allPassing(), linux);
    expect(code).toBe(0);
    expect(status(summary, 'build-ios')).toMatchObject({ status: 'not-run' });
  });

  it('fills in a reason when a failing runner gives none', async () => {
    const { summary } = await verify(['--only', 'lint'], { lint: () => Promise.resolve({ status: 'fail' }) });
    expect(status(summary, 'lint')?.reason).toBeTruthy();
    expect(validateVerifyRun(summary)).toEqual([]);
  });
});
