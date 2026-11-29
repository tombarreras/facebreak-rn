// The CI `gate` job (contracts/ci-gate.md): the single check that means "mergeable".
// `node scripts/ci/gate.ts` reads NEEDS_JSON (`${{ toJSON(needs) }}`), GITHUB_EVENT_NAME and
// PR_DRAFT, writes the decision to $GITHUB_STEP_SUMMARY and exits 1 unless the gate is green.
import { appendFileSync } from 'node:fs';

export type JobResult = 'success' | 'failure' | 'cancelled' | 'skipped';

export interface GateInput {
  readonly static: JobResult;
  readonly 'android-build': JobResult;
  readonly android: JobResult;
  readonly ios: JobResult;
  readonly event: string;
  readonly draft: boolean;
}

export interface GateDecision {
  readonly ok: boolean;
  readonly message: string;
}

export const IOS_PENDING = 'iOS pending: mark ready for review';

export function decideGate(input: GateInput): GateDecision {
  const problems: string[] = [];
  for (const job of ['static', 'android-build', 'android'] as const) {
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

function jobResult(needs: Record<string, { result?: string } | undefined>, name: string): JobResult {
  const r = needs[name]?.result;
  return r === 'success' || r === 'failure' || r === 'cancelled' || r === 'skipped' ? r : 'failure';
}

if (import.meta.main) {
  const needs = JSON.parse(process.env.NEEDS_JSON ?? '{}') as Record<string, { result?: string }>;
  const decision = decideGate({
    static: jobResult(needs, 'static'),
    'android-build': jobResult(needs, 'android-build'),
    android: jobResult(needs, 'android'),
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
