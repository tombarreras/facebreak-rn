// Tells the gate whether a failed iOS job failed on the tests or on the hosted macOS runner (001 FR-020,
// amended 2026-12-17; 010 A-48). `node scripts/ci/ios-failure-kind.ts` reads artifacts/verify/summary.json
// and writes `kind=none|infra|test` to $GITHUB_OUTPUT.
// infra: every failed check failed on a simulator command timing out (simctl hung on a slow runner).
// test: anything else, a missing summary included, so an unknown failure still blocks.
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export type IosFailureKind = 'none' | 'infra' | 'test';

/** The step names IosSimulator gives its xcrun commands (scripts/verify/device/ios.ts). */
export const SIMULATOR_STEPS = ['simctl list', 'simulator boot', 'install', 'launch', 'warm-up launch', 'get_app_container', 'app languages'] as const;

const simulatorTimeout = new RegExp(`^(${SIMULATOR_STEPS.join('|')}): timed out after \\d+m$`);

interface RunLike {
  readonly checks?: readonly { readonly status?: string; readonly reason?: string }[];
}

export function classifyIosRun(run: RunLike | undefined): IosFailureKind {
  const checks = run?.checks;
  if (!Array.isArray(checks)) return 'test';
  const failed = (checks as NonNullable<RunLike['checks']>).filter((c) => c.status === 'fail');
  if (failed.length === 0) return 'none';
  return failed.every((c) => simulatorTimeout.test(c.reason ?? '')) ? 'infra' : 'test';
}

if (import.meta.main) {
  const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
  const path = join(repoRoot, 'artifacts', 'verify', 'summary.json');
  let run: RunLike | undefined;
  try {
    run = existsSync(path) ? (JSON.parse(readFileSync(path, 'utf8')) as RunLike) : undefined;
  } catch {
    run = undefined;
  }
  const kind = classifyIosRun(run);
  console.log(`iOS failure kind: ${kind}`);
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `kind=${kind}\n`);
}
