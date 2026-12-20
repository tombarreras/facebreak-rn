// .github/workflows/privacy-policy.yml against 007 contracts/privacy.md § Hosted page (T052; FR-041, A-16).
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { parse } from 'yaml';

interface Step {
  id?: string;
  name?: string;
  uses?: string;
  run?: string;
  with?: Record<string, unknown>;
  env?: Record<string, string>;
}
interface Workflow {
  on: { push?: { branches?: string[]; paths?: string[] }; workflow_dispatch?: unknown };
  permissions: Record<string, string>;
  jobs: Record<string, { permissions?: unknown; steps: Step[] }>;
}

const text = readFileSync(join(resolve(__dirname, '..', '..'), '.github', 'workflows', 'privacy-policy.yml'), 'utf8');
const workflow = parse(text) as Workflow;
const steps = Object.values(workflow.jobs).flatMap((job) => job.steps);

describe('.github/workflows/privacy-policy.yml', () => {
  it('runs on pushes to main touching the notice and on workflow_dispatch', () => {
    expect(Object.keys(workflow.on).sort()).toEqual(['push', 'workflow_dispatch']);
    expect(workflow.on.push?.branches).toEqual(['main']);
    expect(workflow.on.push?.paths).toEqual(['packages/core/src/privacy/**', 'packages/core/src/i18n/en.ts', 'scripts/privacy/**']);
  });

  it('has only pages: write and id-token: write', () => {
    expect(workflow.permissions).toEqual({ pages: 'write', 'id-token': 'write' });
    for (const job of Object.values(workflow.jobs)) expect(job.permissions).toBeUndefined();
  });

  it('uploads only artifacts/privacy-site and deploys it', () => {
    const uploads = steps.filter((step) => step.uses?.startsWith('actions/upload-pages-artifact@'));
    expect(uploads).toHaveLength(1);
    expect(uploads[0]?.with).toEqual({ path: 'artifacts/privacy-site' });
    expect(steps.filter((step) => step.uses?.startsWith('actions/upload-artifact@'))).toEqual([]);
    expect(steps.some((step) => step.uses?.startsWith('actions/deploy-pages@'))).toBe(true);
  });

  it('pins every action to a full commit SHA', () => {
    for (const step of steps.filter((s) => s.uses !== undefined)) {
      expect(step.uses).toMatch(/^[\w.-]+\/[\w.-]+@[0-9a-f]{40}$/);
    }
    expect(text).toMatch(/upload-pages-artifact@[0-9a-f]{40} # v\d/);
  });

  it('fails when vars.FACEBREAK_PRIVACY_EMAIL is unset, before building', () => {
    const guardIndex = steps.findIndex((step) => step.env?.FACEBREAK_PRIVACY_EMAIL === '${{ vars.FACEBREAK_PRIVACY_EMAIL }}' && /-z "\$FACEBREAK_PRIVACY_EMAIL"/.test(step.run ?? '') && /exit 1/.test(step.run ?? ''));
    const buildIndex = steps.findIndex((step) => step.run === 'node scripts/privacy/build-page.ts');
    expect(guardIndex).toBeGreaterThanOrEqual(0);
    expect(buildIndex).toBeGreaterThan(guardIndex);
    expect(steps[buildIndex]?.env?.FACEBREAK_PRIVACY_EMAIL).toBe('${{ vars.FACEBREAK_PRIVACY_EMAIL }}');
  });

  it('never uses a secret', () => {
    expect(text).not.toMatch(/secrets\./);
  });
});
