export const meta = {
  name: 'speckit-feature',
  description: 'Run one Spec Kit feature unattended: clarify, plan, tasks, build loop, review, PR, CI, then merge when the gate is green',
  whenToUse: 'Once a feature spec exists on main. args: { feature: "specs/NNN-name", maxIterations?: 4, startAt?: "clarify"|"plan"|"tasks"|"implement"|"review"|"pr"|"ci", merge?: true }',
  phases: [
    { title: 'Prepare', detail: 'feature branch from origin/main + preflight' },
    { title: 'Clarify', detail: '/speckit-clarify, answered from the native app and inventory' },
    { title: 'Plan', detail: '/speckit-plan' },
    { title: 'Tasks', detail: '/speckit-tasks + /speckit-analyze' },
    { title: 'Build', detail: 'implement -> verify -> fix -> converge, until converged' },
    { title: 'Review', detail: 'independent reviewers, each finding adversarially verified' },
    { title: 'PR', detail: 'commit, push, open PR (draft unless ready)' },
    { title: 'CI', detail: 'wait for the PR gate, fix failures (up to 3 rounds)' },
    { title: 'Merge', detail: 'merge under the constitution autopilot conditions' },
  ],
}

// ---------- args ----------
const A = typeof args === 'string' ? { feature: args } : (args || {})
if (!A.feature) throw new Error('args.feature is required, e.g. { feature: "specs/002-live-camera-classification" }')
const FEATURE = A.feature.replace(/\\/g, '/').replace(/\/$/, '')
const BRANCH = FEATURE.split('/').pop()
const MAX_ITER = A.maxIterations || 4
const MAX_FIX = 3
const MAX_CI_ROUNDS = 3
const MERGE = A.merge !== false
const ORDER = ['clarify', 'plan', 'tasks', 'implement', 'review', 'pr', 'ci']
const START = ORDER.indexOf(A.startAt || 'clarify')
if (START < 0) throw new Error(`startAt must be one of ${ORDER.join(', ')}`)
const at = (stage) => START <= ORDER.indexOf(stage)

// ---------- shared context ----------
const CONTEXT = `
You are one stage of an unattended Spec Kit pipeline for the FaceBreak React Native / Expo app
(repo root = current working directory). Feature directory: ${FEATURE}. Feature branch: ${BRANCH}.
This app is a port of a finished native Android app. The source of truth for behaviour is the
native app at C:\\projects\\tombarreras\\facebreak (read it, never modify it) and its summary in
specs/native-app-inventory.md.

Ground rules (from .specify/memory/constitution.md, v1.3.0 "Autopilot" and "Delegated reviews"):
- No human is available. Never ask questions. Make the most reasonable decision, preferring
  what the native app does, and record any non-obvious decision as an "Assumption" in
  ${FEATURE}/research.md (create it if needed). Report status "blocked" ONLY for things the
  maintainer alone can do: credentials or secrets, store/payment/developer accounts, signing
  material, legal sign-off, or anything that costs money. Put each such question in "blockers".
- Delegated reviews: where a spec says the maintainer reviews or approves something (fixture
  selections, machine translations, user-facing wording), you do that review yourself and record
  it in ${FEATURE}/research.md under "Delegated reviews": what you reviewed, what you checked,
  and what you decided. Fixture approvals: set approvedBy to "claude (delegated by tombarreras)".
  Fixture images go to the private repo tombarreras/faces-ml-models (local clone
  C:\\projects\\tombarreras\\faces-ml-models): push a branch there and merge it with a pull
  request; never push to its main.
- Spec Kit skills live in .claude/skills/<name>/SKILL.md. To run one, invoke it with the Skill
  tool (e.g. skill "speckit-plan"); if that is unavailable, read its SKILL.md and follow it.
- Work only on branch ${BRANCH}. Never commit to or push to main. Never force-push. Merging
  happens only in the pipeline's Merge stage.
- Never commit secrets, signing material, model files (*.tflite) or fixture images (see .gitignore).
- Never weaken, skip, or delete a test or check to make it pass. Fix the code, or if the test is
  genuinely wrong per the spec, say so explicitly in your result.
- Do not install global tools or change machine-level settings; project-local devDependencies are fine.
- Do not add attribution or "Co-Authored-By" lines to commit messages or PR descriptions.
- The GitHub API allows 5,000 requests per hour for the whole account. Never run more than one
  CI watcher, and poll no more often than every 2 minutes.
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
    openTasks: { type: 'integer', description: 'unchecked tasks remaining in tasks.md after converge, excluding BLOCKED: and MOVED TO tasks' },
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
    prNumber: { type: 'integer', description: '0 if no PR' },
    prUrl: { type: 'string' },
    draft: { type: 'boolean' },
    notes: { type: 'string' },
  },
  required: ['committed', 'pushed', 'prNumber', 'prUrl', 'draft', 'notes'],
}

const CI = {
  type: 'object',
  properties: {
    gate: { type: 'string', enum: ['success', 'failure', 'pending', 'missing'] },
    headSha: { type: 'string' },
    rounds: { type: 'integer', description: 'fix rounds used' },
    summary: { type: 'string', description: 'per-job results and what was fixed' },
    blockers: { type: 'array', items: { type: 'string' } },
  },
  required: ['gate', 'headSha', 'rounds', 'summary', 'blockers'],
}

const MERGED = {
  type: 'object',
  properties: {
    merged: { type: 'boolean' },
    mergeCommit: { type: 'string' },
    reason: { type: 'string' },
  },
  required: ['merged', 'mergeCommit', 'reason'],
}

const checkpoint = (msg) =>
  `When done, if there are changes, stage them (git add -A, respecting .gitignore) and commit on ${BRANCH} with message "${msg}". Do not push.`

const report = { feature: FEATURE, branch: BRANCH, stages: [] }
const stop = (stage, r) => {
  report.stages.push({ stage, ...r })
  report.result = `blocked at ${stage}`
  report.blockers = r?.blockers || []
  log(`Blocked at ${stage}: ${(r?.blockers || []).join('; ')}`)
  return report
}

// ---------- Prepare ----------
phase('Prepare')
const prep = await agent(`${CONTEXT}
Preflight. Do the following and report:
1. git fetch origin. Confirm ${FEATURE}/spec.md exists on origin/main or in the working tree. If not, status "blocked".
2. Get onto branch ${BRANCH}: if it exists (locally or on origin), switch to it and merge origin/main into it
   (resolve conflicts sensibly; never rebase a pushed branch). Otherwise create it from origin/main
   (git switch -c ${BRANCH} origin/main). If the working tree has uncommitted changes unrelated to ${FEATURE},
   status "blocked".
3. Make sure .specify/feature.json points at ${FEATURE}.
4. Run npm ci if node_modules is missing or package-lock.json changed, and npm run assets:fetch if assets/models is empty.
5. ${checkpoint(`Start ${BRANCH}`)}
Also note in the summary: node/npm versions, and whether gh is authenticated.`,
  { label: 'preflight', schema: STATUS, effort: 'low' })
if (!prep || prep.status === 'blocked') return stop('prepare', prep || { status: 'blocked', blockers: ['preflight agent failed'] })
report.stages.push({ stage: 'prepare', ...prep })

// ---------- Clarify ----------
if (at('clarify')) {
  phase('Clarify')
  const clarify = await agent(`${CONTEXT}
Run the speckit-clarify skill for ${FEATURE} non-interactively. For every question the skill would ask,
answer it yourself from, in order: the native app's behaviour (source at C:\\projects\\tombarreras\\facebreak and
specs/native-app-inventory.md), decisions already recorded in specs/*/spec.md, the constitution, then the skill's
recommended option. Encode each answer into spec.md the way the skill does (Clarifications section, session dated today)
and note "answered from <source>". Leave the spec with no NEEDS CLARIFICATION markers.
Report status "blocked" only for questions that are maintainer-only under the ground rules, listing them.
${checkpoint(`Clarify ${BRANCH}`)}`,
    { label: 'clarify', schema: STATUS })
  if (!clarify || clarify.status === 'blocked') return stop('clarify', clarify || { status: 'blocked', blockers: ['clarify agent failed'] })
  report.stages.push({ stage: 'clarify', ...clarify })
}

// ---------- Plan ----------
if (at('plan')) {
  phase('Plan')
  const plan = await agent(`${CONTEXT}
Run the speckit-plan skill for ${FEATURE}. Produce plan.md (with a complete Constitution Check against Principles I-VI),
research.md, data-model.md, contracts/ and quickstart.md as the skill requires. Resolve every NEEDS CLARIFICATION yourself
via research.md assumptions. Build on what earlier features already built (read their specs/*/plan.md and the code) rather
than re-planning it. Prefer current stable versions of libraries already in package.json; pin any new ones.
The dev machine is Windows: iOS builds/simulators run only in CI (macOS); Android builds and device checks also run in CI.
${checkpoint(`Plan ${BRANCH}`)}`,
    { label: 'plan', schema: STATUS })
  if (!plan || plan.status === 'blocked') return stop('plan', plan || { status: 'blocked', blockers: ['plan agent failed'] })
  report.stages.push({ stage: 'plan', ...plan })
}

// ---------- Tasks ----------
if (at('tasks')) {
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
Run \`npm run verify${mode === 'fast' ? ':fast' : ''}\` from the repo root.
Report every check separately. Use result "env-unavailable" ONLY when the machine itself cannot run the check
(iOS on Windows; Android native build, emulator or Maestro not installed locally; these run in CI) - never for missing
models/fixtures, failing tests or build errors, which are "fail". For failures, include failing test names and the key
error lines (trimmed, not whole logs).`,
  { label, phase: 'Build', schema: VERIFY, effort: 'low' })

const failing = (v) => (v?.checks || []).filter(c => c.result === 'fail')
let lastVerify = null
let converged = START > ORDER.indexOf('implement')
let reviewClean = START > ORDER.indexOf('review')

if (at('implement')) {
  phase('Build')
  for (let iter = 1; iter <= MAX_ITER && !converged; iter++) {
    log(`Build iteration ${iter}/${MAX_ITER}`)
    const impl = await agent(`${CONTEXT}
Run the speckit-implement skill for ${FEATURE}: work through every unchecked task in tasks.md in order, marking each [X]
as you complete it. Write tests alongside code. After each phase of tasks, run \`npm run verify:fast\` and fix what you
broke before moving on. Device checks (Android/iOS build, golden, e2e) run in CI after the PR opens; make them as likely
to pass as you can (e.g. update Maestro flows and golden references the feature changes).
If a task needs something maintainer-only, implement everything possible, leave the task unchecked with a
"BLOCKED: <reason>" note, and continue.
${checkpoint(`Implement ${BRANCH} (iteration ${iter})`)}`,
      { label: `implement#${iter}`, phase: 'Build', schema: STATUS })
    if (!impl) return stop(`implement#${iter}`, { status: 'blocked', blockers: ['implement agent failed'] })
    if (impl.status === 'blocked') {
      if (iter === 1) return stop('implement#1', impl)
      report.stages.push({ stage: `implement#${iter}`, ...impl })
      report.blockers = impl.blockers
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
    if (failing(v).length) log(`Still failing after ${MAX_FIX} fix attempts: ${failing(v).map(c => c.name).join(', ')}`)

    const conv = await agent(`${CONTEXT}
Run the speckit-converge skill for ${FEATURE}: compare the codebase against spec.md, plan.md and tasks.md and append any
remaining unbuilt or incorrectly built work as new tasks in tasks.md. Also append a task for each of these still-failing
checks, if any: ${JSON.stringify(failing(v).map(c => c.name))}.
Do not count tasks marked "BLOCKED:" (maintainer-only) or "MOVED TO specs/NNN-..." (split into a later spec that
exists on this branch) as open work; every other unchecked task counts in openTasks.
${checkpoint(`Converge ${BRANCH} (iteration ${iter})`)}`,
      { label: `converge#${iter}`, phase: 'Build', schema: CONVERGE })
    report.stages.push({ stage: `build#${iter}`, implement: impl.summary, verify: v, converge: conv })
    // Open tasks block convergence too: a feature must not merge with work left unchecked (009 nearly did).
    // Tasks marked "BLOCKED:" (maintainer-only) or "MOVED TO specs/NNN" are not counted (see the converge prompt).
    converged = !!conv && conv.newTasks === 0 && (conv.openTasks ?? 1) === 0 && !failing(v).length
  }
  if (!converged) log(`Did not converge within ${MAX_ITER} iterations - continuing to review; PR will be a draft.`)
}

// ---------- Review ----------
if (at('review')) {
  phase('Review')
  const LENSES = [
    { key: 'correctness', prompt: 'Find real correctness bugs in the code changed on this branch: logic errors, unhandled cases, race conditions, broken build/CI config.' },
    { key: 'spec', prompt: `Check the branch against ${FEATURE}/spec.md (every FR, acceptance scenario and success criterion), the native app's behaviour it ports, and the constitution (Principles I-VI, privacy, release constraints). Report requirements that are unmet or only superficially met.` },
    { key: 'tests', prompt: 'Audit the tests and the verify gate for weakness: tests that pass vacuously, skipped/conditional tests, checks that can silently succeed (e.g. missing models passing), assertions that do not test the behaviour named, gate steps that do not fail the exit code.' },
  ]
  const reviewed = await pipeline(
    LENSES,
    l => agent(`${CONTEXT}
You are an independent reviewer. Do NOT edit files. Diff to review: \`git diff origin/main...HEAD\` (plus untracked files).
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

  reviewClean = true
  if (confirmed.length) {
    const fixed = await agent(`${CONTEXT}
Fix these confirmed review findings (each was independently verified):
${JSON.stringify(confirmed, null, 2)}
Add or strengthen tests so each fix is proven. Then run \`npm run verify:fast\` and make it pass.
Report status "blocked" if any finding could not be fixed, listing which in "blockers".
${checkpoint(`Address review findings for ${BRANCH}`)}`,
      { label: 'review-fix', phase: 'Review', schema: STATUS })
    reviewClean = !!fixed && fixed.status === 'ok'
    report.stages.push({ stage: 'review-fix', ...(fixed || {}) })
  }
  lastVerify = await runVerify('fast', 'verify:final')
  report.finalVerify = lastVerify
}

// ---------- PR ----------
let prNumber = 0
let ready = converged && reviewClean && (!lastVerify || !failing(lastVerify).length)
if (at('pr')) {
  phase('PR')
  const envGaps = (lastVerify?.checks || []).filter(c => c.result === 'env-unavailable')
  const pr = await agent(`${CONTEXT}
Finalize branch ${BRANCH}.
1. Commit any remaining changes (${checkpoint(`Finalize ${BRANCH}`)}) - but you MAY push in step 2.
2. Push with exactly \`git push -u origin ${BRANCH}\` as its own command (never chain it with other commands). Then, in a
   separate command, open a pull request to main with gh${ready ? '' : ' as a DRAFT (the pipeline did not converge, verify or clear review)'}.
   If a PR for the branch already exists, update its body${ready ? ' and mark it ready (gh pr ready)' : ''} instead.
3. PR title: the feature name from ${FEATURE}/spec.md. PR body, written for the maintainer: what was built, the local verify
   results, what CI will check, any BLOCKED tasks, assumptions recorded in research.md, the "Delegated reviews" it made, and
   two or three spot checks worth doing after merge. No attribution line.
Report the PR number.
Final local verify: ${JSON.stringify(lastVerify)}
Checks that run only in CI: ${JSON.stringify(envGaps)}
Ready: ${ready}`,
    { label: 'pr', phase: 'PR', schema: PR, effort: 'low' })
  report.pr = pr
  if (!pr || !pr.pushed || !pr.prNumber) return stop('pr', { status: 'blocked', blockers: [pr?.notes || 'PR agent failed'] })
  prNumber = pr.prNumber
  ready = ready && !pr.draft
}

// ---------- CI ----------
phase('CI')
const ci = await agent(`${CONTEXT}
Get the CI gate of the pull request for branch ${BRANCH}${prNumber ? ` (#${prNumber})` : ''} green.
Loop, up to ${MAX_CI_ROUNDS} fix rounds:
1. Find the newest "ci" workflow run for the PR's head commit (gh run list --branch ${BRANCH} --limit 1). Wait for it with
   \`timeout 540 gh run watch <run id> --interval 120 --exit-status\`, repeating the command until the run completes
   (each call must stay under the 10-minute tool limit). Do not start other watchers.
2. If the gate job succeeded, stop: gate "success".
3. If it failed: read the failing jobs' annotations and logs (gh run view --log-failed) and download their artifacts
   (gh run download <id> -n <name> -D <a new temp dir>) - golden reports, Maestro output, screenshots, device logs.
   - If the cause is CI infrastructure (runner lost, "device offline", network, a GitHub outage), re-run the failed jobs once
     (gh run rerun <id> --failed) without counting a fix round.
   - Otherwise fix the root cause on ${BRANCH} (same rules: never weaken a test), run npm run verify:fast, commit, and push with
     exactly \`git push origin ${BRANCH}\` as its own command. That starts a new run; go back to step 1.
4. A golden reference may only change when the feature intentionally changes model outputs; say why in the commit message
   (constitution Principle IV).
Report the final gate result, the head commit SHA, the rounds used and a per-job summary. If it is still red after
${MAX_CI_ROUNDS} rounds, report gate "failure" with the remaining causes in "blockers".`,
  { label: 'ci', phase: 'CI', schema: CI })
report.ci = ci
if (!ci || ci.gate !== 'success') {
  report.result = 'CI not green: draft left for the maintainer'
  report.blockers = ci?.blockers || ['ci agent failed']
  return report
}

// ---------- Merge ----------
phase('Merge')
if (!MERGE) { report.result = 'gate green; merge disabled by args'; return report }
if (!ready) {
  report.result = 'gate green, but not merged: the pipeline did not converge or clear review (draft PR left)'
  return report
}
const merged = await agent(`${CONTEXT}
Merge stage (constitution v1.3.0 Autopilot). Merge the pull request for branch ${BRANCH}${prNumber ? ` (#${prNumber})` : ''} only if ALL hold:
- the PR is open and not a draft;
- its head commit is ${ci.headSha} (nothing was pushed after CI went green);
- the required "gate" check on that commit is "success" (gh pr checks);
- ${FEATURE}/tasks.md has no unchecked task except ones marked "BLOCKED:" or "MOVED TO specs/NNN-..." (and that spec exists).
If so, run \`gh pr merge <number> --merge --delete-branch\` (never --admin, never --auto). Then update the local checkout:
git switch main, then git pull --ff-only origin main.
If any condition fails, do not merge; report merged=false with the reason.`,
  { label: 'merge', phase: 'Merge', schema: MERGED, effort: 'low' })
report.merge = merged
report.result = merged?.merged ? 'merged' : `not merged: ${merged?.reason || 'merge agent failed'}`
return report
