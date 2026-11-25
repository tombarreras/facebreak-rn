// Turns artifacts/verify/summary.json into a $GITHUB_STEP_SUMMARY table and workflow annotations
// (contracts/ci-gate.md): one ::error per failed check and one ::warning per flaky check.
// `node scripts/ci/step-summary.ts [title]`
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import type { VerifyRun } from '@facebreak/core';
import { formatDuration } from '@facebreak/core';

const escapeCell = (text: string) => text.replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
// Workflow commands need %, CR and LF escaped in the message.
const escapeCommand = (text: string) => text.replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A');

export function summaryMarkdown(run: VerifyRun, title = 'Verify'): string {
  const lines = [
    `## ${title} (${run.mode}) - ${run.host.os}`,
    '',
    '| Check | Status | Time | Details |',
    '|-------|--------|------|---------|',
    ...run.checks.map((c) => {
      const status = c.status === 'fail' ? '**FAIL**' : c.status;
      const time = c.status === 'not-run' ? '' : formatDuration(c.durationMs);
      const details = [c.reason, c.details[0] ? `\`${c.details[0]}\`` : undefined].filter(Boolean).join(' ');
      return `| ${c.id} | ${status} | ${time} | ${escapeCell(details)} |`;
    }),
    '',
    `Exit code: ${run.exitCode}`,
    '',
  ];
  return lines.join('\n');
}

export function annotations(run: VerifyRun): string[] {
  return run.checks.flatMap((c) => {
    if (c.status !== 'fail' && c.status !== 'flaky') return [];
    const kind = c.status === 'fail' ? 'error' : 'warning';
    const message = `${c.reason ?? c.status}${c.details[0] ? ` (details: ${c.details[0]})` : ''}`;
    return [`::${kind} title=verify ${c.id}::${escapeCommand(message)}`];
  });
}

if (import.meta.main) {
  const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
  const path = join(repoRoot, 'artifacts', 'verify', 'summary.json');
  const title = process.argv[2] ?? 'Verify';
  if (!existsSync(path)) {
    console.log(`::error title=verify::${title}: artifacts/verify/summary.json was not written (the verify command did not finish)`);
    if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `## ${title}\n\nNo summary: the verify command did not finish.\n`);
  } else {
    const run = JSON.parse(readFileSync(path, 'utf8')) as VerifyRun;
    if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, summaryMarkdown(run, title));
    for (const line of annotations(run)) console.log(line);
  }
}
