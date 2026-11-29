// secrets (FR-023, research A-18, A-23): gitleaks over the PR's commits (origin/main..HEAD) and the
// working tree, with .gitleaks.toml. Locally it is not-run when gitleaks is not installed; in CI
// (CI set) a missing gitleaks is a failure. Without GITLEAKS_BIN, a project-local install made by
// `node scripts/ci/install-gitleaks.ts` (node_modules/.cache) is used before PATH (research A-41). Reasons name the file and rule, never the secret.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { gitleaksBinaryPath, projectLocalDir } from '../../ci/install-gitleaks.ts';
import type { CheckContext, CheckOutcome } from '../types.ts';
import { exited } from './tool.ts';

export const REASON_NOT_INSTALLED = 'gitleaks not installed';

interface GitleaksFinding {
  readonly RuleID?: string;
  readonly File?: string;
  readonly StartLine?: number;
  readonly Commit?: string;
}

export function describeFindings(findings: readonly GitleaksFinding[]): string {
  const first = findings[0];
  if (!first) return 'gitleaks reported findings';
  const where = `${(first.File ?? '?').replace(/\\/g, '/')}${first.StartLine ? `:${first.StartLine}` : ''}`;
  const commit = first.Commit ? ` in commit ${first.Commit.slice(0, 12)}` : '';
  const more = findings.length > 1 ? ` (+${findings.length - 1} more)` : '';
  return `${where} matches rule ${first.RuleID ?? '?'}${commit}${more}`;
}

function readReport(path: string): GitleaksFinding[] {
  if (!existsSync(path)) return [];
  try {
    const parsed = JSON.parse(readFileSync(path, 'utf8')) as unknown;
    return Array.isArray(parsed) ? (parsed as GitleaksFinding[]) : [];
  } catch {
    return [];
  }
}

export async function secrets(ctx: CheckContext): Promise<CheckOutcome> {
  const local = gitleaksBinaryPath(projectLocalDir(ctx.repoRoot));
  const gitleaks = ctx.env.GITLEAKS_BIN ?? (existsSync(local) ? local : 'gitleaks');
  const version = await ctx.run(gitleaks, ['version'], { timeoutMs: 30_000 });
  if (version.exitCode !== 0) {
    return ctx.ci
      ? { status: 'fail', reason: `${REASON_NOT_INSTALLED}: CI must install gitleaks 8.30.1 (scripts/ci/install-gitleaks.ts)` }
      : { status: 'not-run', reason: REASON_NOT_INSTALLED };
  }
  const config = join(ctx.repoRoot, '.gitleaks.toml');
  const reportDir = join(ctx.artifactsDir, 'verify');
  const gitReport = join(reportDir, 'gitleaks-git.json');
  const dirReport = join(reportDir, 'gitleaks-dir.json');
  const common = ['--config', config, '--redact', '--no-banner', '--report-format', 'json', '--exit-code', '1'];

  const hasMain = (await ctx.run('git', ['rev-parse', '--verify', '--quiet', 'origin/main'], { timeoutMs: 30_000 })).exitCode === 0;
  const range = hasMain ? ['--log-opts=origin/main..HEAD'] : [];
  if (!hasMain) ctx.log('[secrets] origin/main not found: scanning the whole history\n');
  const git = await ctx.run(gitleaks, ['git', ...range, ...common, '--report-path', gitReport, ctx.repoRoot], { timeoutMs: 10 * 60_000 });
  // Scan "." from the repo root so gitleaks reports repo-relative paths: the `^`-anchored
  // allowlist entries in .gitleaks.toml (android/, ios/, assets/models/, ...) match only those.
  const dir = await ctx.run(gitleaks, ['dir', ...common, '--report-path', dirReport, '.'], { cwd: ctx.repoRoot, timeoutMs: 10 * 60_000 });

  const root = ctx.repoRoot.replace(/\\/g, '/').toLowerCase();
  const relative = (file?: string) => {
    const f = (file ?? '').replace(/\\/g, '/');
    return f.toLowerCase().startsWith(`${root}/`) ? f.slice(root.length + 1) : f;
  };
  const findings = [...readReport(gitReport), ...readReport(dirReport)].map((f) => ({ ...f, File: relative(f.File) }));
  const details = [ctx.rel(gitReport), ctx.rel(dirReport)];
  if (findings.length > 0) return { status: 'fail', reason: describeFindings(findings), details };
  for (const [name, result] of [
    ['gitleaks git', git],
    ['gitleaks dir', dir],
  ] as const) {
    if (result.exitCode !== 0) return { status: 'fail', reason: `${name} ${exited(result.exitCode, result.timedOut, result.spawnError)}`, details };
  }
  return { status: 'pass', details };
}
