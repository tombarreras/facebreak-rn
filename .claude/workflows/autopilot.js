export const meta = {
  name: 'autopilot',
  description: 'Build every remaining feature in order with speckit-feature, merging each before starting the next',
  whenToUse: 'To run the whole port unattended. args: { features?: ["specs/NNN-name", ...], startAt?: "specs/NNN-name" }',
  phases: [
    { title: 'Specify', detail: 'create the spec 001 amendments feature if it does not exist' },
    { title: 'Features', detail: 'speckit-feature per feature, in order; stop at the first one not merged' },
  ],
}

const A = args || {}
const AMENDMENTS = 'specs/009-foundation-amendments'
const DEFAULT = [
  AMENDMENTS,
  // Split out of 009 on 2026-11-30: work that needs 009's workflows and caches on main first.
  'specs/010-census-and-post-merge',
  'specs/002-live-camera-classification',
  'specs/003-all-classifiers',
  'specs/004-still-image-analysis',
  'specs/005-share-result',
  'specs/006-premium-purchase-restore',
  'specs/007-settings-privacy-licenses',
  'specs/008-localization',
]
let features = A.features || DEFAULT
if (A.startAt) {
  const i = features.indexOf(A.startAt)
  if (i < 0) throw new Error(`startAt ${A.startAt} is not in the feature list`)
  features = features.slice(i)
}

const STATUS = {
  type: 'object',
  properties: {
    status: { type: 'string', enum: ['ok', 'blocked'] },
    summary: { type: 'string' },
    blockers: { type: 'array', items: { type: 'string' } },
  },
  required: ['status', 'summary', 'blockers'],
}

const results = []

if (features.includes(AMENDMENTS)) {
  phase('Specify')
  const spec = await agent(`
You prepare one feature spec for an unattended Spec Kit pipeline (FaceBreak React Native / Expo port; repo root = cwd).
Follow .specify/memory/constitution.md v1.3.0. No human is available: never ask questions.

If ${AMENDMENTS}/spec.md already exists on origin/main, do nothing and report ok.
Otherwise:
1. git fetch origin, then create branch 009-foundation-amendments from origin/main.
2. Collect every requirement in specs/002-* to specs/008-* (and their checklists) that says spec 001's test and CI
   foundation must change or gain something, plus these known follow-ups from spec 001:
   - a 16 KB page-size alignment check on the Android build's native libraries (the native app failed on 16 KB devices);
   - release-guard coverage for any new test-only fakes and pseudo-locales that later features add;
   - near-tie multi-face fixtures;
   - pipeline-level fixtures for GenderModel2, HairStyleModel4 and EyeColorModel3 (full faces; the eye-colour ones were
     removed because they are eye strips), selected from E:\\mldata and approved by the agent under delegated reviews;
   - keep a warm Gradle cache for main: caches on feature branches are not shared and the 10 GB repository limit evicts
     main's cache (save the Gradle cache only from main, so pull requests restore main's);
   - cache the iOS build so the ios job gets back under 30 minutes (SC-003 was raised to 45 on 2026-11-30). The current
     Pods cache does nothing: build-ios runs \`expo prebuild --clean\`, which deletes ios/ (and the restored Pods) after
     the restore. Consider ccache, as the Android job uses, and remove or fix the Pods cache.
3. Run the speckit-specify skill (.claude/skills/speckit-specify/SKILL.md) to write ${AMENDMENTS}/spec.md for a feature
   named "Foundation amendments" covering exactly that list. Run its quality checklist and resolve every item yourself.
4. Commit on the branch, push with exactly \`git push -u origin 009-foundation-amendments\` as its own command, open a PR
   to main titled "Spec: foundation amendments (009)", and stop. The next stage builds on the same branch and PR.
No attribution lines in commits or the PR.`,
    { label: 'specify-009', phase: 'Specify', schema: STATUS })
  results.push({ feature: AMENDMENTS, stage: 'specify', ...spec })
  if (!spec || spec.status === 'blocked') return { results, result: 'blocked writing the amendments spec' }
}

phase('Features')
for (const feature of features) {
  log(`Starting ${feature}`)
  const r = await workflow('speckit-feature', { feature })
  results.push(r)
  if (!r || r.result !== 'merged') {
    log(`${feature} did not merge (${r?.result || 'workflow failed'}); stopping so later features build on merged work`)
    return { results, result: `stopped at ${feature}`, blockers: r?.blockers || [] }
  }
  log(`${feature} merged`)
}
return { results, result: 'all features merged' }
