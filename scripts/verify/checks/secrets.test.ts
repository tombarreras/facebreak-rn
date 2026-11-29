import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { FakeCommand } from '../test-support/fake-context.ts';
import { fakeContext } from '../test-support/fake-context.ts';
import { gitleaksBinaryPath, projectLocalDir } from '../../ci/install-gitleaks.ts';
import { describeFindings, REASON_NOT_INSTALLED, secrets } from './secrets.ts';

describe('secrets check', () => {
  let root: string;
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'facebreak-secrets-'));
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  const missing: FakeCommand = ({ args }) => (args[0] === 'version' ? { exitCode: null, spawnError: 'ENOENT' } : {});

  it('is not-run (gitleaks not installed) locally when gitleaks is missing', async () => {
    const outcome = await secrets(fakeContext({ id: 'secrets', repoRoot: root, answer: missing }));
    expect(outcome).toEqual({ status: 'not-run', reason: REASON_NOT_INSTALLED });
  });

  it('uses the project-local install in node_modules/.cache when GITLEAKS_BIN is not set', async () => {
    const local = gitleaksBinaryPath(projectLocalDir(root));
    mkdirSync(join(local, '..'), { recursive: true });
    writeFileSync(local, '');
    const ctx = fakeContext({ id: 'secrets', repoRoot: root });
    await secrets(ctx);
    expect(ctx.commands.find((c) => c.args[0] === 'version')?.command).toBe(local);
    expect(ctx.commands.find((c) => c.args[0] === 'dir')?.command).toBe(local);
  });

  it('prefers GITLEAKS_BIN over the project-local install', async () => {
    const local = gitleaksBinaryPath(projectLocalDir(root));
    mkdirSync(join(local, '..'), { recursive: true });
    writeFileSync(local, '');
    const ctx = fakeContext({ id: 'secrets', repoRoot: root, env: { GITLEAKS_BIN: 'custom-gitleaks' } });
    await secrets(ctx);
    expect(ctx.commands.find((c) => c.args[0] === 'version')?.command).toBe('custom-gitleaks');
  });

  it('fails in CI when gitleaks is missing', async () => {
    const outcome = await secrets(fakeContext({ id: 'secrets', repoRoot: root, env: { CI: 'true' }, answer: missing }));
    expect(outcome.status).toBe('fail');
    expect(outcome.reason).toContain(REASON_NOT_INSTALLED);
  });

  it('runs gitleaks git on origin/main..HEAD and gitleaks dir on the working tree with .gitleaks.toml', async () => {
    const ctx = fakeContext({ id: 'secrets', repoRoot: root });
    const outcome = await secrets(ctx);
    expect(outcome.status).toBe('pass');
    const git = ctx.commands.find((c) => c.args[0] === 'git');
    const dir = ctx.commands.find((c) => c.args[0] === 'dir');
    expect(git?.args).toEqual(expect.arrayContaining(['--log-opts=origin/main..HEAD', '--config', join(root, '.gitleaks.toml'), '--redact']));
    expect(dir?.args).toEqual(expect.arrayContaining(['--config', join(root, '.gitleaks.toml'), '--redact']));
  });

  it('scans the working tree as "." from the repo root so the anchored allowlist paths match', async () => {
    const ctx = fakeContext({ id: 'secrets', repoRoot: root });
    await secrets(ctx);
    const dir = ctx.commands.find((c) => c.args[0] === 'dir');
    expect(dir?.args.at(-1)).toBe('.');
    expect(dir?.args).not.toContain(root);
    expect(dir?.options.cwd).toBe(root);
  });

  it('fails on a finding, naming the file and rule but never the secret value', async () => {
    const ctx = fakeContext({
      id: 'secrets',
      repoRoot: root,
      answer: ({ args }) => {
        if (args[0] !== 'dir') return {};
        const report = args[args.indexOf('--report-path') + 1] ?? '';
        mkdirSync(join(report, '..'), { recursive: true });
        writeFileSync(report, JSON.stringify([{ RuleID: 'facebreak-signing-material', File: 'test.keystore', StartLine: 0, Secret: 'REDACTED', Match: 'hunter2' }]));
        return { exitCode: 1 };
      },
    });
    const outcome = await secrets(ctx);
    expect(outcome).toMatchObject({ status: 'fail', reason: 'test.keystore matches rule facebreak-signing-material' });
    expect(outcome.reason).not.toContain('hunter2');
  });

  it('scans the whole history when origin/main is not available', async () => {
    const ctx = fakeContext({ id: 'secrets', repoRoot: root, answer: ({ command }) => (command === 'git' ? { exitCode: 1 } : {}) });
    await secrets(ctx);
    expect(ctx.commands.find((c) => c.args[0] === 'git')?.args.some((a) => a.startsWith('--log-opts'))).toBe(false);
  });

  it('describes several findings', () => {
    expect(describeFindings([{ RuleID: 'aws-access-token', File: 'src\\a.ts', StartLine: 3, Commit: 'abcdef1234567890' }, { RuleID: 'x' }])).toBe(
      'src/a.ts:3 matches rule aws-access-token in commit abcdef123456 (+1 more)',
    );
  });
});
