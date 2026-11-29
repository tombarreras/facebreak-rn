// The golden report (contracts/golden-formats.md): report.json data and report.md text.
import type { GoldenFinding } from './comparator.ts';
import type { GoldenLevel, GoldenPlatform } from './schemas.ts';

export interface LevelSummary {
  readonly total: number;
  readonly passed: number;
  readonly failed: number;
}

export interface GoldenReport {
  readonly platform: GoldenPlatform;
  readonly levels: Readonly<Record<GoldenLevel, LevelSummary>>;
  /** Failures first, then by model and fixture. */
  readonly findings: readonly GoldenFinding[];
  readonly passed: boolean;
}

function summarize(findings: readonly GoldenFinding[], level: GoldenLevel): LevelSummary {
  const at = findings.filter((f) => f.level === level);
  const passed = at.filter((f) => f.status === 'pass').length;
  return { total: at.length, passed, failed: at.length - passed };
}

function order(a: GoldenFinding, b: GoldenFinding): number {
  if (a.status !== b.status) return a.status === 'fail' ? -1 : 1;
  const key = (f: GoldenFinding) => `${f.model}\u0000${f.fixtureId}\u0000${f.level}`;
  return key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0;
}

/** Builds the report. A non-null run error (golden-results.json `error`) is a failure. */
export function buildReport(platform: GoldenPlatform, findings: readonly GoldenFinding[], runError: string | null = null): GoldenReport {
  const all = [...findings];
  if (runError !== null) {
    all.push({
      fixtureId: '-',
      model: '-',
      level: '-',
      platform,
      status: 'fail',
      reason: 'run-error',
      maxAbsDiff: null,
      worstLabel: null,
      expectedTop: [],
      actualTop: null,
      inputHashMatch: null,
      message: runError,
    });
  }
  all.sort(order);
  return {
    platform,
    levels: { model: summarize(all, 'model'), pipeline: summarize(all, 'pipeline') },
    findings: all,
    passed: all.every((f) => f.status === 'pass'),
  };
}

/** `FAIL  <model>  <fixture>  <level>  <reason>  <message>` */
export function failLine(f: GoldenFinding): string {
  return ['FAIL', f.model, f.fixtureId, f.level, f.reason ?? 'fail', f.message].join('  ');
}

export function formatReportMarkdown(report: GoldenReport): string {
  const failures = report.findings.filter((f) => f.status === 'fail');
  const lines: string[] = [...failures.map(failLine)];
  if (failures.length > 0) lines.push('');
  lines.push(`# Golden report (${report.platform})`, '');
  lines.push(`Result: ${report.passed ? 'PASS' : 'FAIL'}`, '');
  lines.push('| Level | Total | Passed | Failed |', '|-------|-------|--------|--------|');
  for (const level of ['model', 'pipeline'] as const) {
    const s = report.levels[level];
    lines.push(`| ${level} | ${s.total} | ${s.passed} | ${s.failed} |`);
  }
  lines.push('', '| Status | Model | Fixture | Level | Reason | Max abs diff | Input hash match | Details |');
  lines.push('|--------|-------|---------|-------|--------|--------------|------------------|---------|');
  for (const f of report.findings) {
    const diff = f.maxAbsDiff === null ? '' : Number.isFinite(f.maxAbsDiff) ? f.maxAbsDiff.toFixed(6) : 'inf';
    const hash = f.inputHashMatch === null ? '' : f.inputHashMatch ? 'yes' : 'no';
    lines.push(`| ${f.status} | ${f.model} | ${f.fixtureId} | ${f.level} | ${f.reason ?? ''} | ${diff} | ${hash} | ${f.message.replace(/\|/g, '\\|')} |`);
  }
  return `${lines.join('\n')}\n`;
}
