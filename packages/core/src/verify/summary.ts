// The summary table printed at the end of a verify run (contracts/verify-cli.md, Output).
import type { CheckResult } from './check-result.ts';
import type { VerifyRun } from './run-plan.ts';

/** The contract's CHECK column width; it widens when a run has a longer ID (004 golden-still-android). */
const MIN_ID_WIDTH = 19;
const STATUS_WIDTH = 9;
const TIME_WIDTH = 5;
const GAP = '    ';
const INDENT = '  ';

function idWidth(checks: readonly CheckResult[]): number {
  return Math.max(MIN_ID_WIDTH, ...checks.map((c) => c.id.length + 2));
}

export function formatDuration(ms: number): string {
  const total = Math.round(ms / 1000);
  if (total < 60) return `${total}s`;
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${minutes}m${String(seconds).padStart(2, '0')}s`;
}

function statusText(result: CheckResult): string {
  return result.status === 'fail' ? 'FAIL' : result.status;
}

function rowLines(result: CheckResult, idColumn: number): string[] {
  const detailsColumn = INDENT.length + idColumn + STATUS_WIDTH + TIME_WIDTH + GAP.length;
  const time = result.status === 'not-run' ? '' : formatDuration(result.durationMs);
  const head = `${INDENT}${result.id.padEnd(idColumn)}${statusText(result).padEnd(STATUS_WIDTH)}${time.padStart(TIME_WIDTH)}`;
  const reason = result.reason ?? '';
  const firstDetail = result.details[0];
  if (result.status === 'fail') {
    const lines = [`${head}${GAP}${reason}`.trimEnd()];
    if (firstDetail) lines.push(`${' '.repeat(detailsColumn)}-> ${firstDetail}`);
    return lines;
  }
  if (result.status === 'flaky') {
    const text = firstDetail ? `${reason} -> ${firstDetail}` : reason;
    return [`${head}${GAP}${text}`.trimEnd()];
  }
  return [`${head}${GAP}${reason}`.trimEnd()];
}

function headerLine(run: VerifyRun): string {
  const scope = run.only ? `${run.mode}, --only ${run.only.join(',')}` : run.job ? `${run.mode}, --job ${run.job}` : run.mode;
  const platform = run.platform ? `, --platform ${run.platform}` : '';
  const ios = run.host.iosAvailable ? '' : ', iOS unavailable on this host';
  return `FaceBreak verify (${scope}${platform}) - ${run.host.os}${ios}`;
}

export function formatSummary(run: VerifyRun): string {
  const failed = run.checks.filter((c) => c.status === 'fail').length;
  const flaky = run.checks.filter((c) => c.status === 'flaky').length;
  const notRun = run.checks.filter((c) => c.status === 'not-run').length;
  const width = idWidth(run.checks);
  const lines = [
    headerLine(run),
    '',
    `${INDENT}${'CHECK'.padEnd(width)}${'STATUS'.padEnd(STATUS_WIDTH)}${'TIME'.padStart(TIME_WIDTH)}${GAP}DETAILS`,
    ...run.checks.flatMap((c) => rowLines(c, width)),
    '',
    `RESULT: ${failed > 0 ? 'FAIL' : 'PASS'} (${failed} failed, ${flaky} flaky, ${notRun} not run)`,
  ];
  if (!run.gate) lines.push('NOT A COMPLETION GATE');
  return `${lines.join('\n')}\n`;
}
