// .github/workflows/release-android.yml against specs/011-release-builds (FR-001 to FR-003, FR-007, FR-008).
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { parse } from 'yaml';

interface Step {
  name?: string;
  uses?: string;
  run?: string;
  if?: string;
  env?: Record<string, string>;
  with?: Record<string, unknown>;
}
interface Job {
  if?: string;
  needs?: string;
  environment?: string;
  permissions?: Record<string, string>;
  steps: Step[];
}
interface Workflow {
  on: Record<string, unknown>;
  permissions: Record<string, string>;
  jobs: Record<string, Job>;
}

const root = resolve(__dirname, '..', '..');
const text = readFileSync(join(root, '.github', 'workflows', 'release-android.yml'), 'utf8');
const workflow = parse(text) as Workflow;
const { build, publish } = workflow.jobs as { build: Job; publish: Job };
const SIGNING = /secrets\.(ANDROID_UPLOAD_\w+|PLAY_SERVICE_ACCOUNT_JSON)/;
const DISPATCH = "github.event_name == 'workflow_dispatch'";

describe('.github/workflows/release-android.yml', () => {
  it('starts by hand, or on pull requests that change the release files, and has read-only permissions', () => {
    expect(Object.keys(workflow.on).sort()).toEqual(['pull_request', 'workflow_dispatch']);
    expect(workflow.on.pull_request).toEqual({ branches: ['main'], paths: ['.github/workflows/release-android.yml', 'scripts/release/**'] });
    expect(workflow.permissions).toEqual({ contents: 'read' });
    expect(build.permissions).toEqual({ contents: 'read', checks: 'read' });
    expect(publish.permissions).toBeUndefined();
    expect(Object.keys(workflow.jobs).sort()).toEqual(['build', 'publish']);
  });

  it('publishes only a run started by hand on main, behind the protected environment', () => {
    expect(publish).toMatchObject({ needs: 'build', environment: 'play-release', if: `${DISPATCH} && github.ref == 'refs/heads/main'` });
    expect(build.if).toBe("github.event_name == 'pull_request' || github.ref == 'refs/heads/main'");
    expect(build.steps[0]).toMatchObject({ name: 'Require a green gate on this commit', if: DISPATCH });
  });

  it('gives the signing key and service account to the publish job only', () => {
    expect(JSON.stringify(build)).not.toMatch(SIGNING);
    expect(JSON.stringify(publish)).toMatch(SIGNING);
  });

  it('runs no package manager or Gradle beside the signing key', () => {
    const scripts = publish.steps.map((s) => s.run ?? '').join('\n');
    expect(scripts).not.toMatch(/\b(npm|npx|yarn|pnpm|gradlew?)\b/);
    const imports = [...readFileSync(join(root, 'scripts', 'release', 'play-upload.ts'), 'utf8').matchAll(/^import .* from '([^']+)'/gm)].map((m) => m[1]);
    expect(imports.length).toBeGreaterThan(0);
    for (const name of imports) expect(name).toMatch(/^node:/);
  });

  it('uploads only the encrypted app bundle, and only for a real release', () => {
    const uploads = [...build.steps, ...publish.steps].filter((s) => s.uses?.startsWith('actions/upload-artifact@'));
    expect(uploads).toHaveLength(1);
    expect(uploads[0]).toMatchObject({ if: DISPATCH, with: { path: '${{ runner.temp }}/app-release.aab.enc' } });
  });

  it('pins every action to a full commit SHA', () => {
    for (const step of [...build.steps, ...publish.steps].filter((s) => s.uses !== undefined)) expect(step.uses).toMatch(/^[\w.-]+\/[\w./-]+@[0-9a-f]{40}$/);
  });
});
