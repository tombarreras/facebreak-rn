import { classify, diffArgs, isDocsOnly } from './docs-only.ts';

describe('docs-only', () => {
  it('is true only when every changed file is Markdown', () => {
    expect(isDocsOnly(['specs/002-x/plan.md', 'README.md', '.claude/skills/a/SKILL.MD'])).toBe(true);
    expect(isDocsOnly(['specs/002-x/plan.md', 'src/app.ts'])).toBe(false);
    expect(isDocsOnly(['golden/fixtures.manifest.json'])).toBe(false);
    expect(isDocsOnly(['e2e/flows/smoke.yaml'])).toBe(false);
    expect(isDocsOnly([])).toBe(false);
  });

  it('diffs a pull request against its base branch and a push against the previous head', () => {
    expect(diffArgs({ event: 'pull_request', baseRef: 'main' })).toEqual(['diff', '--name-only', 'origin/main...HEAD']);
    expect(diffArgs({ event: 'push', before: 'a'.repeat(40), sha: 'b'.repeat(40) })).toEqual(['diff', '--name-only', 'a'.repeat(40), 'b'.repeat(40)]);
  });

  it('runs the full gate on manual runs, new branches and anything it cannot read', () => {
    expect(diffArgs({ event: 'workflow_dispatch' })).toBeUndefined();
    expect(diffArgs({ event: 'push', before: '0'.repeat(40), sha: 'b'.repeat(40) })).toBeUndefined();
    expect(diffArgs({ event: 'pull_request' })).toBeUndefined();
    expect(classify({ event: 'workflow_dispatch' }, () => 'README.md').docsOnly).toBe(false);
    const failing = classify({ event: 'pull_request', baseRef: 'main' }, () => {
      throw new Error('bad revision');
    });
    expect(failing.docsOnly).toBe(false);
    expect(failing.reason).toContain('full gate');
    expect(classify({ event: 'pull_request', baseRef: 'main' }, () => '').docsOnly).toBe(false);
  });

  it('classifies the git output', () => {
    const git = jest.fn(() => 'specs/003-x/spec.md\r\nREADME.md\n');
    expect(classify({ event: 'pull_request', baseRef: 'main' }, git)).toEqual({
      docsOnly: true,
      files: ['specs/003-x/spec.md', 'README.md'],
      reason: 'documentation only (2 file(s)): device checks skipped',
    });
    expect(git).toHaveBeenCalledWith(['diff', '--name-only', 'origin/main...HEAD']);
    expect(classify({ event: 'pull_request', baseRef: 'main' }, () => 'README.md\napp.config.ts').reason).toBe(
      '1 non-documentation file(s), e.g. app.config.ts: full gate',
    );
  });
});
