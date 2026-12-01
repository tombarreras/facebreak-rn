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
  readonly event: string;
  readonly draft: boolean;
}

export interface GateDecision {
  readonly ok: boolean;
  readonly message: string;
}

export const IOS_PENDING = 'iOS pending: mark ready for review';
export const DOCS_ONLY = 'documentation only; device checks skipped';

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
  } else if (input.ios !== 'success') {
    problems.push(`ios ${input.ios}`);
  }
  if (problems.length > 0) return { ok: false, message: `gate: FAIL (${problems.join('; ')})` };
  return { ok: true, message: note ? `gate: PASS for Android only; ${note}` : 'gate: PASS' };
}

type Needs = Record<string, { result?: string; outputs?: Record<string, string> } | undefined>;

function jobResult(needs: Needs, name: string): JobResult {
  const r = needs[name]?.result;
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
  }
}
