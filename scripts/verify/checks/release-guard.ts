// release-guard (FR-006, research §3): exports the production JS bundles for both platforms and
// fails if any exported file contains the fake frame source's sentinel or is byte-identical to
// a fixture file.
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

import { generateFixtureMap } from '../../fixtures/generate-map.ts';
import type { CheckContext, CheckOutcome } from '../types.ts';
import { exited, nodeTool } from './tool.ts';

export const SENTINEL = ['FACEBREAK', 'FAKE', 'FRAME', 'SOURCE'].join('_');
const EXPORT_TIMEOUT_MS = 15 * 60_000;

function walk(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });
}

const sha256 = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');
const posix = (path: string) => path.split(sep).join('/');

export interface ExportFinding {
  readonly kind: 'sentinel' | 'fixture';
  /** The exported file, relative to the repo root. */
  readonly file: string;
  /** For fixture findings: the fixture file it matches, relative to the repo root. */
  readonly fixture?: string;
}

/** Scans an export directory for the sentinel and for files identical to fixture files. */
export function scanExport(repoRoot: string, exportDir: string, fixturesDir: string): ExportFinding[] {
  const sentinel = Buffer.from(SENTINEL, 'utf8');
  const fixtureHashes = new Map<string, string>();
  for (const file of walk(fixturesDir)) fixtureHashes.set(sha256(readFileSync(file)), posix(relative(repoRoot, file)));
  const findings: ExportFinding[] = [];
  for (const file of walk(exportDir).sort()) {
    const bytes = readFileSync(file);
    const rel = posix(relative(repoRoot, file));
    if (bytes.includes(sentinel)) findings.push({ kind: 'sentinel', file: rel });
    const fixture = fixtureHashes.get(sha256(bytes));
    if (fixture) findings.push({ kind: 'fixture', file: rel, fixture });
  }
  return findings;
}

export function describeFinding(finding: ExportFinding): string {
  return finding.kind === 'sentinel'
    ? `${SENTINEL} found in production bundle ${finding.file}`
    : `fixture ${finding.fixture ?? '?'} found in production export ${finding.file}`;
}

export async function releaseGuard(ctx: CheckContext): Promise<CheckOutcome> {
  const exportDir = join(ctx.artifactsDir, 'release-guard', 'export');
  rmSync(exportDir, { recursive: true, force: true });
  // The fixture map must exist so that a broken alias would really pull fixtures into the bundle.
  generateFixtureMap(ctx.repoRoot);
  const result = await ctx.run(
    process.execPath,
    [nodeTool(ctx.repoRoot, 'expo/bin/cli'), 'export', '--platform', 'android', '--platform', 'ios', '--output-dir', exportDir],
    { timeoutMs: EXPORT_TIMEOUT_MS, env: { ...ctx.env, APP_VARIANT: 'production', CI: '1', EXPO_NO_TELEMETRY: '1' } },
  );
  if (result.exitCode !== 0) {
    const lastLine = result.tail.split('\n').filter((l) => l.trim() !== '').at(-1) ?? '';
    return { status: 'fail', reason: `production export ${exited(result.exitCode, result.timedOut, result.spawnError)}: ${lastLine}`.trim() };
  }
  const bundles = walk(exportDir).filter((f) => /\.(hbc|js)$/.test(f));
  if (bundles.length === 0) return { status: 'fail', reason: `production export wrote no bundle to ${ctx.rel(exportDir)}` };
  const findings = scanExport(ctx.repoRoot, exportDir, join(ctx.repoRoot, 'fixtures'));
  for (const finding of findings) ctx.log(`[release-guard] ${describeFinding(finding)}\n`);
  if (findings.length > 0) {
    const first = findings[0];
    return { status: 'fail', reason: first ? describeFinding(first) : 'findings', details: [ctx.rel(exportDir)] };
  }
  ctx.log(`[release-guard] scanned ${walk(exportDir).length} exported files, ${bundles.length} bundles: clean\n`);
  return { status: 'pass', details: [ctx.rel(exportDir)] };
}
