// release-guard (001 FR-006; 009 FR-007 - FR-013, contracts/release-guard.md): every test-only
// surface in surfaces.json is checked in three passes.
//   1. Registry and coverage (no build): the registry is valid, every src/testing/ module is
//      covered by exactly one entry, every entry's modules exist and contain its markers.
//   2. Test bundle: `expo export` with APP_VARIANT=test; every marker is in each platform's bundle.
//   3. Production bundle: `expo export` with APP_VARIANT=production; no marker in any exported file,
//      and no exported file is byte-identical to a fixture file (001).
// The report is written to artifacts/verify/release-guard/report.json.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

import type { BundleFile, CoverageFinding, MarkerFinding, SourceModule, SurfaceRegistry } from '@facebreak/core';
import { coverageFindings, markerFindings, parseSurfaceRegistry, SurfaceRegistryError } from '@facebreak/core';

import { generateFixtureMap } from '../../fixtures/generate-map.ts';
import { exited, nodeTool } from '../checks/tool.ts';
import type { CheckContext, CheckOutcome } from '../types.ts';

/** The fake frame source's marker (001); kept for callers of the 001 check. */
export const SENTINEL = ['FACEBREAK', 'FAKE', 'FRAME', 'SOURCE'].join('_');
export const REGISTRY_FILE = ['scripts', 'verify', 'release-guard', 'surfaces.json'] as const;
export const PLATFORMS = ['android', 'ios'] as const;
type Platform = (typeof PLATFORMS)[number];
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

/** Scans an export directory for the 001 sentinel and for files identical to fixture files. */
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

/** Every file under src/testing/, as paths relative to that folder with its source text. */
export function readTestingModules(repoRoot: string): SourceModule[] {
  const dir = join(repoRoot, 'src', 'testing');
  return walk(dir)
    .map((file) => ({ path: posix(relative(dir, file)), source: readFileSync(file, 'utf8') }))
    .sort((a, b) => (a.path < b.path ? -1 : 1));
}

type PassResult = 'pass' | 'fail' | 'not-run';

export interface SurfaceReport {
  readonly name: string;
  readonly spec: string;
  readonly requirement: string;
  readonly markers: readonly string[];
  readonly coverage: PassResult;
  readonly testBundle: Record<Platform, PassResult>;
  readonly productionBundle: Record<Platform, PassResult>;
}

export interface ReleaseGuardReport {
  readonly surfaces: readonly SurfaceReport[];
  readonly unregisteredModules: readonly string[];
  readonly fixturesInProduction: readonly string[];
  readonly native: 'not-applicable' | 'pass' | 'fail' | 'not-run';
  readonly problems: readonly string[];
}

function reportPath(ctx: CheckContext): string {
  return join(ctx.artifactsDir, 'verify', 'release-guard', 'report.json');
}

function writeReport(ctx: CheckContext, report: ReleaseGuardReport): string {
  const path = reportPath(ctx);
  mkdirSync(join(path, '..'), { recursive: true });
  writeFileSync(path, `${JSON.stringify(report, null, 2)}\n`);
  return ctx.rel(path);
}

function firstWithCount(problems: readonly string[]): string {
  const [first = 'failed'] = problems;
  return problems.length > 1 ? `${first} (+${problems.length - 1} more)` : first;
}

function platformOf(file: string): Platform | undefined {
  const parts = posix(file).split('/');
  return PLATFORMS.find((p) => parts.includes(p));
}

async function exportBundles(ctx: CheckContext, variant: 'test' | 'production', exportDir: string): Promise<string | undefined> {
  rmSync(exportDir, { recursive: true, force: true });
  const result = await ctx.run(
    process.execPath,
    [nodeTool(ctx.repoRoot, 'expo/bin/cli'), 'export', '--platform', 'android', '--platform', 'ios', '--output-dir', exportDir],
    { timeoutMs: EXPORT_TIMEOUT_MS, env: { ...ctx.env, APP_VARIANT: variant, CI: '1', EXPO_NO_TELEMETRY: '1' } },
  );
  if (result.exitCode !== 0) {
    const lastLine = result.tail.split('\n').filter((l) => l.trim() !== '').at(-1) ?? '';
    return `${variant} export ${exited(result.exitCode, result.timedOut, result.spawnError)}: ${lastLine}`.trim();
  }
  const bundles = walk(exportDir).filter((f) => /\.(hbc|js)$/.test(f));
  if (bundles.length === 0) return `${variant} export wrote no bundle to ${ctx.rel(exportDir)}`;
  return undefined;
}

function bundleFiles(ctx: CheckContext, exportDir: string, platform?: Platform): BundleFile[] {
  return walk(exportDir)
    .filter((f) => platform === undefined || platformOf(relative(exportDir, f)) === platform)
    .sort()
    .map((f) => ({ path: ctx.rel(f), bytes: readFileSync(f) }));
}

/** Release packages to scan for native surfaces (contracts/release-guard.md, pass 3 native). */
function releasePackages(ctx: CheckContext): string[] {
  const dir = join(ctx.artifactsDir, 'build', 'android', 'release');
  return walk(dir).filter((f) => /\.(apk|aab)$/.test(f));
}

export async function releaseGuard(ctx: CheckContext): Promise<CheckOutcome> {
  // The asset maps must exist, so that a broken alias would really pull fixtures into the bundle.
  generateFixtureMap(ctx.repoRoot);

  // Pass 1: registry, coverage, stale entries, markers in source. Runs before any export.
  let registry: SurfaceRegistry;
  const registryPath = join(ctx.repoRoot, ...REGISTRY_FILE);
  try {
    registry = parseSurfaceRegistry(JSON.parse(readFileSync(registryPath, 'utf8')) as unknown);
  } catch (error) {
    const message = error instanceof SurfaceRegistryError ? error.message : `surfaces.json: ${error instanceof Error ? error.message : String(error)}`;
    ctx.log(`[release-guard] ${message}\n`);
    return { status: 'fail', reason: message };
  }
  const coverage: CoverageFinding[] = coverageFindings(registry, readTestingModules(ctx.repoRoot));
  const unregisteredModules = coverage.filter((f) => f.kind === 'unregistered').map((f) => `src/testing/${f.module ?? ''}`);
  const surfaceReports = new Map<string, SurfaceReport>(
    registry.surfaces.map((s) => [
      s.name,
      {
        name: s.name,
        spec: s.spec,
        requirement: s.requirement,
        markers: s.markers,
        coverage: coverage.some((f) => f.surface === s.name) ? 'fail' : 'pass',
        testBundle: { android: 'not-run', ios: 'not-run' },
        productionBundle: { android: 'not-run', ios: 'not-run' },
      },
    ]),
  );
  const nativeSurfaces = registry.surfaces.filter((s) => s.native === true);
  const report = (problems: readonly string[], fixturesInProduction: readonly string[] = [], native: ReleaseGuardReport['native'] = nativeSurfaces.length > 0 ? 'not-run' : 'not-applicable') =>
    writeReport(ctx, { surfaces: [...surfaceReports.values()], unregisteredModules, fixturesInProduction, native, problems });

  for (const finding of coverage) ctx.log(`[release-guard] ${finding.message}\n`);
  if (coverage.length > 0) {
    const problems = coverage.map((f) => f.message);
    return { status: 'fail', reason: firstWithCount(problems), details: [report(problems)] };
  }

  // Pass 2: the test-variant bundle of each platform contains every marker.
  const testDir = join(ctx.artifactsDir, 'release-guard', 'export-test');
  const testExportProblem = await exportBundles(ctx, 'test', testDir);
  if (testExportProblem) return { status: 'fail', reason: testExportProblem, details: [report([testExportProblem])] };
  const testFindings: MarkerFinding[] = [];
  for (const platform of PLATFORMS) {
    const findings = markerFindings(registry, bundleFiles(ctx, testDir, platform), 'test', platform);
    testFindings.push(...findings);
    for (const surface of registry.surfaces) {
      const entry = surfaceReports.get(surface.name);
      if (entry) entry.testBundle[platform] = findings.some((f) => f.surface === surface.name) ? 'fail' : 'pass';
    }
  }

  // Pass 3: the production bundle contains no marker and no fixture file.
  const prodDir = join(ctx.artifactsDir, 'release-guard', 'export');
  const prodExportProblem = await exportBundles(ctx, 'production', prodDir);
  if (prodExportProblem) {
    const problems = [...testFindings.map((f) => f.message), prodExportProblem];
    return { status: 'fail', reason: firstWithCount(problems), details: [report(problems)] };
  }
  const prodFindings = markerFindings(registry, bundleFiles(ctx, prodDir), 'production');
  for (const platform of PLATFORMS) {
    for (const surface of registry.surfaces) {
      const entry = surfaceReports.get(surface.name);
      const leaked = prodFindings.some((f) => f.surface === surface.name && platformOf(f.file ?? '') === platform);
      const leakedShared = prodFindings.some((f) => f.surface === surface.name && platformOf(f.file ?? '') === undefined);
      if (entry) entry.productionBundle[platform] = leaked || leakedShared ? 'fail' : 'pass';
    }
  }
  const fixtureFindings = scanExport(ctx.repoRoot, prodDir, join(ctx.repoRoot, 'fixtures')).filter((f) => f.kind === 'fixture');

  // Native surfaces: scan the release package when there is one; never `pass` without one.
  let native: ReleaseGuardReport['native'] = 'not-applicable';
  const nativeProblems: string[] = [];
  let nativeNotRun: string | undefined;
  if (nativeSurfaces.length > 0) {
    const packages = releasePackages(ctx);
    if (packages.length === 0) {
      native = 'not-run';
      nativeNotRun = `native surface(s) ${nativeSurfaces.map((s) => s.name).join(', ')}: no release package in ${ctx.rel(join(ctx.artifactsDir, 'build', 'android', 'release'))} to scan`;
    } else {
      const nativeRegistry: SurfaceRegistry = { version: 1, surfaces: nativeSurfaces };
      const found = markerFindings(nativeRegistry, packages.map((p) => ({ path: ctx.rel(p), bytes: readFileSync(p) })), 'production');
      nativeProblems.push(...found.map((f) => f.message.replace('production bundle', 'release package')));
      native = found.length > 0 ? 'fail' : 'pass';
    }
  }

  const problems = [
    ...testFindings.map((f) => f.message),
    ...prodFindings.map((f) => f.message),
    ...fixtureFindings.map(describeFinding),
    ...nativeProblems,
  ];
  const fixturesInProduction = fixtureFindings.map((f) => f.file);
  const reportRel = report(problems, fixturesInProduction, native);
  for (const entry of surfaceReports.values()) {
    const test = PLATFORMS.every((p) => entry.testBundle[p] === 'pass') ? 'pass' : 'fail';
    const production = PLATFORMS.every((p) => entry.productionBundle[p] === 'pass') ? 'clean' : 'LEAKED';
    ctx.log(`[release-guard] ${entry.name}: coverage ${entry.coverage}, test ${test}, production ${production}\n`);
  }
  for (const problem of problems) ctx.log(`[release-guard] ${problem}\n`);
  const details = [reportRel, ctx.rel(prodDir)];
  if (problems.length > 0) return { status: 'fail', reason: firstWithCount(problems), details };
  if (nativeNotRun) return { status: 'not-run', reason: nativeNotRun, details };
  ctx.log(`[release-guard] scanned ${walk(prodDir).length} production files and ${walk(testDir).length} test files: clean\n`);
  return { status: 'pass', details };
}
