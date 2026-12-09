// `npm run golden:drift -- --base <git ref> [--tolerance 0.02]` (010 research R-2,
// contracts/recording-round.md "golden:drift"): lists, as Markdown, every value that moved in the
// reference files that differ from <git ref>. It reports and never gates: exit 0 whatever moved, exit 1
// only when a reference file cannot be read or is not a valid reference.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

import type { ReferenceDriftEntry, ReferenceFile } from '@facebreak/core';
import { DRIFT_TOLERANCE, driftLine, driftSummary, parseReferenceFile, referenceDrift } from '@facebreak/core';

export const REFERENCES_DIR = 'golden/references/';

export interface DriftSources {
  /** Reference file paths (repo-relative, forward slashes) that differ from the base. */
  readonly changedFiles: readonly string[];
  /** The file's text at the base, or null when it did not exist there. */
  readonly readBefore: (path: string) => string | null;
  /** The file's text in the working tree, or null when it was removed. */
  readonly readAfter: (path: string) => string | null;
}

export interface DriftReport {
  readonly exitCode: 0 | 1;
  readonly markdown: string;
  readonly entries: readonly ReferenceDriftEntry[];
}

function parseReference(text: string | null, path: string, side: string): ReferenceFile | null {
  if (text === null) return null;
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (error) {
    throw new Error(`golden:drift: ${path} (${side}) is not readable JSON: ${(error as Error).message}`);
  }
  try {
    return parseReferenceFile(value);
  } catch (error) {
    throw new Error(`golden:drift: ${path} (${side}) is not a valid reference file: ${(error as Error).message}`);
  }
}

export function driftReport(sources: DriftSources, tolerance: number = DRIFT_TOLERANCE): DriftReport {
  const files = sources.changedFiles.filter((f) => f.startsWith(REFERENCES_DIR) && f.endsWith('.json')).sort();
  const lines: string[] = [];
  const entries: ReferenceDriftEntry[] = [];
  try {
    for (const file of files) {
      const before = parseReference(sources.readBefore(file), file, 'base');
      const after = parseReference(sources.readAfter(file), file, 'working tree');
      const found = referenceDrift(before, after, tolerance, file);
      if (found.length === 0) continue;
      entries.push(...found);
      const note = before === null ? ' (new file)' : after === null ? ' (removed)' : '';
      lines.push(`### ${file}${note}`, '', ...found.map(driftLine), '');
    }
  } catch (error) {
    return { exitCode: 1, markdown: (error as Error).message, entries };
  }
  lines.push(driftSummary(entries, tolerance));
  return { exitCode: 0, markdown: lines.join('\n'), entries };
}

/** Sources read from git: changed files against <base>, the base version via `git show`. */
export function gitSources(repoRoot: string, base: string, git = (args: string[]) => execFileSync('git', args, { cwd: repoRoot, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 })): DriftSources {
  const changed = new Set(
    [
      ...git(['diff', '--name-only', base, '--', REFERENCES_DIR]).split('\n'),
      ...git(['ls-files', '--others', '--exclude-standard', '--', REFERENCES_DIR]).split('\n'),
    ].map((l) => l.trim()).filter(Boolean),
  );
  const readGit = (args: string[]) => {
    try {
      return git(args);
    } catch {
      return null;
    }
  };
  return {
    changedFiles: [...changed],
    readBefore: (path) => readGit(['show', `${base}:${path}`]),
    readAfter: (path) => readWorkingFile(repoRoot, path),
  };
}

function readWorkingFile(repoRoot: string, path: string): string | null {
  const full = join(repoRoot, path);
  return existsSync(full) ? readFileSync(full, 'utf8') : null;
}

if (import.meta.main) {
  const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
  const { values } = parseArgs({ options: { base: { type: 'string' }, tolerance: { type: 'string' } }, strict: true });
  const base = values.base ?? 'origin/main';
  const tolerance = values.tolerance === undefined ? DRIFT_TOLERANCE : Number(values.tolerance);
  if (!Number.isFinite(tolerance) || tolerance < 0) {
    console.error(`golden:drift: --tolerance must be a number >= 0 (got ${values.tolerance})`);
    process.exit(1);
  }
  const report = driftReport(gitSources(repoRoot, base), tolerance);
  (report.exitCode === 0 ? console.log : console.error)(report.markdown);
  process.exitCode = report.exitCode;
}
