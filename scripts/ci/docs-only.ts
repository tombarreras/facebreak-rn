// The CI `changes` job (contracts/ci-gate.md): decides whether a change touches only documentation,
// so the Android and iOS device jobs can skip it. `node scripts/ci/docs-only.ts` reads
// GITHUB_EVENT_NAME, BASE_REF (pull requests), BEFORE and SHA (pushes), writes `docs_only=true|false`
// to $GITHUB_OUTPUT and the decision to $GITHUB_STEP_SUMMARY. Anything it cannot classify counts as
// code, so the full gate runs.
import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';

/** Documentation: Markdown files anywhere (specs, plans, READMEs, skill docs). */
export function isDocumentation(path: string): boolean {
  return /\.md$/i.test(path);
}

/** True only when there is at least one changed file and every one is documentation. */
export function isDocsOnly(files: readonly string[]): boolean {
  return files.length > 0 && files.every(isDocumentation);
}

export interface ChangeEvent {
  readonly event: string;
  readonly baseRef?: string | undefined;
  readonly before?: string | undefined;
  readonly sha?: string | undefined;
}

/** The `git diff --name-only` arguments for the event, or undefined when it must run the full gate. */
export function diffArgs(e: ChangeEvent): string[] | undefined {
  if (e.event === 'pull_request' && e.baseRef) return ['diff', '--name-only', `origin/${e.baseRef}...HEAD`];
  if (e.event === 'push' && e.before && e.sha && !/^0+$/.test(e.before)) return ['diff', '--name-only', e.before, e.sha];
  return undefined;
}

export function classify(e: ChangeEvent, git: (args: string[]) => string): { docsOnly: boolean; files: string[]; reason: string } {
  const args = diffArgs(e);
  if (!args) return { docsOnly: false, files: [], reason: `${e.event || 'unknown'} event: full gate` };
  let files: string[];
  try {
    files = git(args).split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  } catch (error) {
    return { docsOnly: false, files: [], reason: `git diff failed (${error instanceof Error ? error.message : String(error)}): full gate` };
  }
  const docsOnly = isDocsOnly(files);
  const code = files.filter((f) => !isDocumentation(f));
  const reason = docsOnly
    ? `documentation only (${files.length} file(s)): device checks skipped`
    : files.length === 0
      ? 'no changed files found: full gate'
      : `${code.length} non-documentation file(s), e.g. ${code[0] ?? ''}: full gate`;
  return { docsOnly, files, reason };
}

if (import.meta.main) {
  const result = classify(
    { event: process.env.GITHUB_EVENT_NAME ?? '', baseRef: process.env.BASE_REF, before: process.env.BEFORE, sha: process.env.SHA },
    (args) => execFileSync('git', args, { encoding: 'utf8' }),
  );
  console.log(`changes: ${result.reason}`);
  for (const f of result.files) console.log(`  ${f}`);
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `docs_only=${String(result.docsOnly)}\n`);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `## Changes\n\n${result.reason}\n`);
}
