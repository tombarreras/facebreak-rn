export const meta = {
  name: 'speckit-feature',
  description: 'Run one Spec Kit feature unattended: plan, tasks, implement/verify/converge loop, review, then PR',
  whenToUse: 'After a feature spec (and clarify) is done. args: { feature: "specs/NNN-name", maxIterations?: 4, startAt?: "plan"|"tasks"|"implement"|"review"|"pr" }',
  phases: [
    { title: 'Prepare', detail: 'feature branch + preflight' },
    { title: 'Plan', detail: '/speckit-plan' },
    { title: 'Tasks', detail: '/speckit-tasks + /speckit-analyze' },
    { title: 'Build', detail: 'implement -> verify -> fix -> converge, until converged' },
    { title: 'Review', detail: 'independent reviewers, each finding adversarially verified' },
    { title: 'PR', detail: 'commit, push, open PR (never merge)' },
  ],
}

// ---------- args ----------
const A = typeof args === 'string' ? { feature: args } : (args || {})
if (!A.feature) throw new Error('args.feature is required, e.g. { feature: "specs/001-test-ci-foundation" }')
const FEATURE = A.feature.replace(/\\/g, '/').replace(/\/$/, '')
const BRANCH = FEATURE.split('/').pop()
const MAX_ITER = A.maxIterations || 4
const MAX_FIX = 3
const ORDER = ['plan', 'tasks', 'implement', 'review', 'pr']
const START = ORDER.indexOf(A.startAt || 'plan')
if (START < 0) throw new Error(`startAt must be one of ${ORDER.join(', ')}`)

// ---------- shared context ----------
const CONTEXT = `
You are one stage of an unattended Spec Kit pipeline for the FaceBreak React Native / Expo app
(repo root = current working directory). Feature directory: ${FEATURE}. Feature branch: ${BRANCH}.

Ground rules (from the project constitution at .specify/memory/constitution.md and the maintainer):
- No human is available. Never ask questions. Make the most reasonable decision, and record any
  non-obvious decision as an "Assumption" in ${FEATURE}/research.md (create it if needed).
  Only report status "blocked" when progress is truly impossible without the maintainer
  (e.g. missing credentials, a product decision the spec does not settle, a paid account).
- Spec Kit skills live in .claude/skills/<name>/SKILL.md. To run one, invoke it with the Skill
  tool (e.g. skill "speckit-plan"); if that is unavailable, read its SKILL.md and follow it.
- Work only on branch ${BRANCH}. Never commit to, push to, or merge into main. Never merge PRs.
- Never commit secrets, signing material, model files (*.tflite) or fixture images (see .gitignore).
- Never weaken, skip, or delete a test or check to make it pass. Fix the code, or if the test is
  genuinely wrong per the spec, say so explicitly in your result.
- Do not install global tools or change machine-level settings; project-local devDependencies are fine.
`

const STATUS = {
  type: 'object',
  properties: {
    status: { type: 'string', enum: ['ok', 'blocked'] },
    summary: { type: 'string' },
    blockers: { type: 'array', items: { type: 'string' } },
  },
  required: ['status', 'summary', 'blockers'],
}

const VERIFY = {
  type: 'object',
  properties: {
    passed: { type: 'boolean', description: 'true only if every check that could run passed' },
    commandFound: { type: 'boolean' },
    checks: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          result: { type: 'string', enum: ['pass', 'fail', 'env-unavailable'] },
          detail: { type: 'string', description: 'failing test names + key error lines; or why the environment could not run it' },
        },
        required: ['name', 'result', 'detail'],
      },
    },
  },
  required: ['passed', 'commandFound', 'checks'],
}

const CONVERGE = {
  type: 'object',
  properties: {
    newTasks: { type: 'integer', description: 'number of tasks appended to tasks.md' },
    openTasks: { type: 'integer', description: 'unchecked tasks remaining in tasks.md after converge' },
    summary: { type: 'string' },
  },
  required: ['newTasks', 'openTasks', 'summary'],
}

const FINDINGS = {
  type: 'object',
  properties: {
    findings: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          file: { type: 'string' },
          line: { type: 'integer' },
          severity: { type: 'string', enum: ['blocker', 'major', 'minor'] },
          claim: { type: 'string' },
          evidence: { type: 'string' },
        },
        required: ['file', 'severity', 'claim', 'evidence'],
      },
    },
  },
  required: ['findings'],
}

const VERDICT = {
  type: 'object',
  properties: { real: { type: 'boolean' }, reason: { type: 'string' } },
  required: ['real', 'reason'],
}

const PR = {
  type: 'object',
  properties: {
    committed: { type: 'boolean' },
    pushed: { type: 'boolean' },
    prUrl: { type: 'string' },
    notes: { type: 'string' },
  },
  required: ['committed', 'pushed', 'prUrl', 'notes'],
}

const checkpoint = (msg) =>
  `When done, if there are changes, stage them (git add -A, respecting .gitignore) and commit on ${BRANCH} with message "${msg}" ` +
  `ending with the line "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>". Do not push.`

const report = { feature: FEATURE, branch: BRANCH, stages: [] }
const stop = (stage, r) => {
  report.stages.push({ stage, ...r })
  report.result = `blocked at ${stage}`
  log(`Blocked at ${stage}: ${(r.blockers || []).join('; ')}`)
  return report
}

// ---------- Prepare ----------
phase('Prepare')
const prep = await agent(`${CONTEXT}
Preflight. Do the following and report:
1. Confirm ${FEATURE}/spec.md exists. If not, status "blocked".
2. If the current branch is main: create and switch to ${BRANCH} (git switch -c ${BRANCH}, or git switch ${BRANCH} if it exists),
   carrying the working-tree changes along. If on another branch that is not ${BRANCH}, status "blocked".
3. Make sure .specify/feature.json points at ${FEATURE}.
4. If .specify/memory/constitution.md starts with a "Sync Impact Report" HTML comment, leave it alone (the maintainer handles it)
   but mention it in the summary.
5. ${checkpoint(`Add spec for ${BRANCH}`)}
Also note in the summary: whether node/npm are installed (versions), whether a git remote exists, and whether gh is authenticated.`,
  { label: 'preflight', schema: STATUS, effort: 'low' })
if (!prep || prep.status === 'blocked') return stop('prepare', prep || { status: 'blocked', blockers: ['preflight agent failed'] })
report.stages.push({ stage: 'prepare', ...prep })

// ---------- Plan ----------
if (START <= 0) {
  phase('Plan')
  const plan = await agent(`${CONTEXT}
Run the speckit-plan skill for ${FEATURE}. Produce plan.md (with a complete Constitution Check against Principles I-VI),
research.md, data-model.md, contracts/ and quickstart.md as the skill requires. Resolve every NEEDS CLARIFICATION yourself
via research.md assumptions unless truly blocking. Prefer current stable versions of Expo SDK, React Native and tooling, and
pin them. Note: the dev machine is Windows, so iOS builds/simulators are unavailable locally (CI on macOS covers iOS).
${checkpoint(`Plan ${BRANCH}`)}`,
    { label: 'plan', schema: STATUS })
  if (!plan || plan.status === 'blocked') return stop('plan', plan || { status: 'blocked', blockers: ['plan agent failed'] })
  report.stages.push({ stage: 'plan', ...plan })
}

// ---------- Tasks ----------
if (START <= 1) {
  phase('Tasks')
  const tasks = await agent(`${CONTEXT}
Run the speckit-tasks skill for ${FEATURE} to produce tasks.md. Every task that changes behaviour must be paired with the test
that proves it (Jest for core, golden tests for models, Maestro for user-facing flows), per the constitution.
${checkpoint(`Tasks for ${BRANCH}`)}`,
    { label: 'tasks', schema: STATUS })
  if (!tasks || tasks.status === 'blocked') return stop('tasks', tasks || { status: 'blocked', blockers: ['tasks agent failed'] })

  const analyze = await agent(`${CONTEXT}
Run the speckit-analyze skill for ${FEATURE} (spec.md, plan.md, tasks.md). It is read-only; after it reports, YOU fix every
CRITICAL and HIGH issue by editing plan.md / tasks.md (not spec.md unless the spec is internally contradictory, in which case
record the change as an assumption in research.md). Re-run the analysis once to confirm no CRITICAL/HIGH remain.
${checkpoint(`Resolve analysis findings for ${BRANCH}`)}`,
    { label: 'analyze', schema: STATUS })
  if (!analyze || analyze.status === 'blocked') return stop('analyze', analyze || { status: 'blocked', blockers: ['analyze agent failed'] })
  report.stages.push({ stage: 'tasks', summary: `${tasks.summary}\n${analyze.summary}` })
}

// ---------- Build loop ----------
const runVerify = (mode, label) => agent(`${CONTEXT}
Verification only. Do NOT edit any files.
Run \`npm run verify${mode === 'fast' ? ' -- --fast' : ''}\` from the repo root (if package.json defines a dedicated fast script such as
verify:fast, use that instead for fast mode). If no verify script exists yet, set commandFound=false and passed=false and
instead run whatever checks exist (tsc, lint, jest) and report each.
Report every check separately. Use result "env-unavailable" ONLY when the machine itself cannot run the check
(e.g. iOS simulator on Windows, no Android emulator/AVD installed) - never for missing models/fixtures, failing tests or
build errors, which are "fail". For failures, include failing test names and the key error lines (trimmed, not whole logs).`,
  { label, phase: 'Build', schema: VERIFY, effort: 'low' })

const failing = (v) => (v?.checks || []).filter(c => c.result === 'fail')
let lastVerify = null
let converged = false

if (START <= 2) {
  phase('Build')
  for (let iter = 1; iter <= MAX_ITER && !converged; iter++) {
    log(`Build iteration ${iter}/${MAX_ITER}`)
    const impl = await agent(`${CONTEXT}
Run the speckit-implement skill for ${FEATURE}: work through every unchecked task in tasks.md in order, marking each [X]
as you complete it. Write tests alongside code. After each phase of tasks, run the fastest available checks
(npm run verify in fast mode once it exists; otherwise tsc/jest) and fix what you broke before moving on.
If a task cannot be done on this machine (e.g. needs macOS), implement everything possible, leave the task unchecked with a
"BLOCKED: <reason>" note, and continue.
${checkpoint(`Implement ${BRANCH} (iteration ${iter})`)}`,
      { label: `implement#${iter}`, phase: 'Build', schema: STATUS })
    if (!impl) return stop(`implement#${iter}`, { status: 'blocked', blockers: ['implement agent failed'] })
    if (impl.status === 'blocked') {
      // Only environment/maintainer-blocked work remains (or nothing could be done). If earlier
      // iterations built something, review it and open a draft PR so CI and the maintainer can unblock it.
      if (iter === 1) return stop('implement#1', impl)
      report.stages.push({ stage: `implement#${iter}`, ...impl })
      log(`Only blocked tasks remain - moving on to review and a draft PR`)
      break
    }

    let v = await runVerify('fast', `verify#${iter}`)
    for (let fix = 1; fix <= MAX_FIX && failing(v).length; fix++) {
      await agent(`${CONTEXT}
The verify gate is failing. Fix the root causes in code (or in a test only if it contradicts ${FEATURE}/spec.md - say so).
Failures:
${JSON.stringify(failing(v), null, 2)}
Re-run the failing checks yourself until they pass.
${checkpoint(`Fix verify failures for ${BRANCH}`)}`,
        { label: `fix#${iter}.${fix}`, phase: 'Build', schema: STATUS })
      v = await runVerify('fast', `verify#${iter}.${fix}`)
    }
    lastVerify = v
    if (failing(v).length) {
      log(`Still failing after ${MAX_FIX} fix attempts: ${failing(v).map(c => c.name).join(', ')}`)
    }

    const conv = await agent(`${CONTEXT}
Run the speckit-converge skill for ${FEATURE}: compare the codebase against spec.md, plan.md and tasks.md and append any
remaining unbuilt or incorrectly built work as new tasks in tasks.md. Also append a task for each of these still-failing
checks, if any: ${JSON.stringify(failing(v).map(c => c.name))}.
Do not count tasks marked "BLOCKED:" (environment-limited) as open work unless they can now be done.
${checkpoint(`Converge ${BRANCH} (iteration ${iter})`)}`,
      { label: `converge#${iter}`, phase: 'Build', schema: CONVERGE })
    report.stages.push({ stage: `build#${iter}`, implement: impl.summary, verify: v, converge: conv })
    converged = !!conv && conv.newTasks === 0 && !failing(v).length
  }
  if (!converged) log(`Did not converge within ${MAX_ITER} iterations - continuing to review; PR will be marked draft.`)
}

// ---------- Review ----------
if (START <= 3) {
  phase('Review')
  const LENSES = [
    { key: 'correctness', prompt: 'Find real correctness bugs in the code changed on this branch: logic errors, unhandled cases, race conditions, broken build/CI config.' },
    { key: 'spec', prompt: `Check the branch against ${FEATURE}/spec.md (every FR, acceptance scenario and success criterion) and the constitution (Principles I-VI, privacy, release constraints). Report requirements that are unmet or only superficially met.` },
    { key: 'tests', prompt: 'Audit the tests and the verify gate for weakness: tests that pass vacuously, skipped/conditional tests, checks that can silently succeed (e.g. missing models passing), assertions that do not test the behaviour named, gate steps that do not fail the exit code.' },
  ]
  const reviewed = await pipeline(
    LENSES,
    l => agent(`${CONTEXT}
You are an independent reviewer. Do NOT edit files. Diff to review: \`git diff main...HEAD\` (plus untracked files).
${l.prompt}
Report only issues you can point at with concrete evidence. An empty list is a fine answer.`,
      { label: `review:${l.key}`, phase: 'Review', schema: FINDINGS }),
    (r, l) => parallel((r?.findings || []).map((f, i) => () =>
      agent(`${CONTEXT}
Do NOT edit files. A reviewer claims this issue on branch ${BRANCH}:
${JSON.stringify(f, null, 2)}
Try hard to REFUTE it by reading the actual code, spec and tests. real=true only if you confirm it is a genuine problem
that matters for this feature. If uncertain, real=false.`,
        { label: `verify:${l.key}#${i + 1}`, phase: 'Review', schema: VERDICT, effort: 'medium' })
        .then(vd => (vd && vd.real ? { ...f, lens: l.key, why: vd.reason } : null))))
  )
  const confirmed = reviewed.flat().filter(Boolean)
  log(`${confirmed.length} confirmed review finding(s)`)
  report.review = confirmed

  if (confirmed.length) {
    await agent(`${CONTEXT}
Fix these confirmed review findings (each was independently verified):
${JSON.stringify(confirmed, null, 2)}
Add or strengthen tests so each fix is proven. Then run the fast verify gate and make it pass.
${checkpoint(`Address review findings for ${BRANCH}`)}`,
      { label: 'review-fix', phase: 'Review', schema: STATUS })
  }
  lastVerify = await runVerify('full', 'verify:full')
  report.finalVerify = lastVerify
}

// ---------- PR ----------
phase('PR')
const ready = converged && lastVerify && !failing(lastVerify).length && START <= 3
const envGaps = (lastVerify?.checks || []).filter(c => c.result === 'env-unavailable')
const pr = await agent(`${CONTEXT}
Finalize branch ${BRANCH}.
1. Commit any remaining changes (${checkpoint(`Finalize ${BRANCH}`)}) - but you MAY push in step 2.
2. If a git remote "origin" exists AND \`gh auth status\` succeeds: push with exactly \`git push -u origin ${BRANCH}\` as its own
   command (never chain it with other commands - deny rules match "git push * main*"), then, in a separate command, open a pull request
   to main with gh${ready ? '' : ' as a DRAFT (the pipeline did not fully converge or verify)'}. If a PR for the branch already exists, update it instead.
   Otherwise do not push; report pushed=false, prUrl="" and say what is missing.
3. PR title: the feature name from ${FEATURE}/spec.md. PR body: summary of what was built, the verify results below, checks
   that could not run in this environment, any BLOCKED tasks, assumptions recorded in research.md, and spot-check suggestions
   for the maintainer. End the body with: "🤖 Generated with [Claude Code](https://claude.com/claude-code)".
NEVER merge the PR, enable auto-merge, or push to main.
Final verify: ${JSON.stringify(lastVerify)}
Environment-limited checks: ${JSON.stringify(envGaps)}
Converged: ${converged}`,
  { label: 'pr', phase: 'PR', schema: PR, effort: 'low' })
report.pr = pr
report.result = ready ? 'ready for maintainer review' : 'needs attention (see stages)'
return report
