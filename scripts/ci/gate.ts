// The CI `gate` job (contracts/ci-gate.md): the single check that means "mergeable".
// `node scripts/ci/gate.ts` reads NEEDS_JSON (`${{ toJSON(needs) }}`), GITHUB_EVENT_NAME and
// PR_DRAFT, writes the decision to $GITHUB_STEP_SUMMARY and exits 1 unless the gate is green.
import { appendFileSync } from 'node:fs';

export type JobResult = 'success' | 'failure' | 'cancelled' | 'skipped';

export interface GateInput {
  /** The job that classifies the change (scripts/ci/docs-only.ts). */
  readonly changes: JobResult;
  /** The change touches only documentation, so the device jobs were skipped. */
  readonly docsOnly: boolean;
  readonly static: JobResult;
  readonly 'android-build': JobResult;
  readonly android: JobResult;
  /** The 16 KB-page emulator lane (009 FR-004 - FR-006). */
  readonly 'android-16kb': JobResult;
  readonly ios: JobResult;
  /** The iOS job's `failure_kind` output (scripts/ci/ios-failure-kind.ts); unset when it did not run. */
  readonly iosFailureKind?: string;
  readonly event: string;
  readonly draft: boolean;
}

export interface GateDecision {
  readonly ok: boolean;
  readonly message: string;
}

export const IOS_PENDING = 'iOS pending: mark ready for review';
export const DOCS_ONLY = 'documentation only; device checks skipped';
/** iOS failed on the hosted macOS runner, not on a test: a warning (001 FR-020, amended 2026-12-17). */
export const IOS_INFRA = 'iOS infrastructure problem, not blocking';

export function decideGate(input: GateInput): GateDecision {
  const problems: string[] = [];
  if (input.changes !== 'success') return { ok: false, message: `gate: FAIL (changes ${input.changes})` };
  if (input.docsOnly) {
    if (input.static !== 'success') problems.push(`static ${input.static}`);
    // A device job that did run (it should not) still has to pass.
    for (const job of ['android-build', 'android', 'android-16kb', 'ios'] as const) {
      if (input[job] !== 'skipped' && input[job] !== 'success') problems.push(`${job} ${input[job]}`);
    }
    if (problems.length > 0) return { ok: false, message: `gate: FAIL (${problems.join('; ')})` };
    return { ok: true, message: `gate: PASS (${DOCS_ONLY})` };
  }
  for (const job of ['static', 'android-build', 'android', 'android-16kb'] as const) {
    if (input[job] !== 'success') problems.push(`${job} ${input[job]}`);
  }
  const iosRequired = input.event === 'workflow_dispatch' || (input.event === 'pull_request' && !input.draft);
  const iosMayBeSkipped = (input.event === 'pull_request' && input.draft) || input.event === 'push';
  let note = '';
  if (input.ios === 'skipped') {
    if (iosRequired || !iosMayBeSkipped) problems.push('ios skipped, but it is required on a ready pull request and on manual runs');
    else note = IOS_PENDING;
  } else if (input.ios === 'cancelled' && input.iosFailureKind === 'test') {
    // Cancelled by the job limit after a check or flow had really failed (010 A-53).
    problems.push('ios cancelled after a real failure');
  } else if (input.ios === 'cancelled') {
    // A job timeout or no macOS runner: GitHub cancels the job either way (010 A-45).
    note = `${IOS_INFRA}: ios cancelled (job timeout or no macOS runner)`;
  } else if (input.ios === 'failure' && input.iosFailureKind === 'infra') {
    note = `${IOS_INFRA}: ios failed only on simulator commands timing out`;
  } else if (input.ios !== 'success') {
    problems.push(`ios ${input.ios}`);
  }
  if (problems.length > 0) return { ok: false, message: `gate: FAIL (${problems.join('; ')})` };
  if (note === IOS_PENDING) return { ok: true, message: `gate: PASS for Android only; ${note}` };
  return { ok: true, message: note ? `gate: PASS; ${note}` : 'gate: PASS' };
}

export type Needs = Record<string, { result?: string; outputs?: Record<string, string> } | undefined>;

/**
 * A job's result from `needs`. GitHub reports `abandoned` for a job that never got a runner (run
 * 50074150401: iOS queued 15 minutes on macos-26); it counts as `cancelled`. Anything else unknown fails.
 */
export function jobResult(needs: Needs, name: string): JobResult {
  const r = needs[name]?.result;
  if (r === 'abandoned') return 'cancelled';
  return r === 'success' || r === 'failure' || r === 'cancelled' || r === 'skipped' ? r : 'failure';
}

if (import.meta.main) {
  const needs = JSON.parse(process.env.NEEDS_JSON ?? '{}') as Needs;
  const decision = decideGate({
    changes: jobResult(needs, 'changes'),
    docsOnly: needs.changes?.outputs?.docs_only === 'true',
    static: jobResult(needs, 'static'),
    'android-build': jobResult(needs, 'android-build'),
    android: jobResult(needs, 'android'),
    'android-16kb': jobResult(needs, 'android-16kb'),
    ios: jobResult(needs, 'ios'),
    iosFailureKind: needs.ios?.outputs?.failure_kind,
    event: process.env.GITHUB_EVENT_NAME ?? '',
    draft: process.env.PR_DRAFT === 'true',
  });
  console.log(decision.message);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `## Gate\n\n${decision.message}\n`);
  if (!decision.ok) {
    console.log(`::error title=gate::${decision.message}`);
    process.exitCode = 1;
  } else if (decision.message.includes(IOS_PENDING)) {
    console.log(`::notice title=gate::${IOS_PENDING}`);
  } else if (decision.message.includes(IOS_INFRA)) {
    console.log(`::warning title=gate::${decision.message.replace('gate: PASS; ', '')}`);
  }
}
