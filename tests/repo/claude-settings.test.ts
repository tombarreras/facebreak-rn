import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const repoRoot = resolve(__dirname, '..', '..');

// Patterns from contracts/ci-gate.md, Repository protection.
const DENIED = [
  'git push origin main*',
  'git push * main*',
  'git push *:main*',
  'git push --force*',
  'git push -f*',
  'git push --force-with-lease*',
  // Merging around the gate: --admin bypasses required checks, --auto merges later unattended.
  'gh pr merge*--admin*',
  'gh pr merge*--auto*',
];

// Autopilot (constitution v1.3.0): the agent merges its own feature pull requests when the gate
// is green, without a prompt. GitHub's branch protection on main requires the gate check.
const ALLOWED = ['gh pr merge*'];

interface Settings {
  permissions?: { deny?: string[]; allow?: string[]; ask?: string[] };
}

function load(): Settings {
  return JSON.parse(readFileSync(join(repoRoot, '.claude', 'settings.json'), 'utf8')) as Settings;
}

describe('.claude/settings.json', () => {
  describe.each(['Bash', 'PowerShell'])('%s', (tool) => {
    it.each(DENIED)('denies %s', (pattern) => {
      expect(load().permissions?.deny).toContain(`${tool}(${pattern})`);
    });

    it.each(ALLOWED)('allows %s', (pattern) => {
      expect(load().permissions?.allow).toContain(`${tool}(${pattern})`);
      expect(load().permissions?.deny).not.toContain(`${tool}(${pattern})`);
    });
  });

  it('allows only merges and asks about nothing', () => {
    const settings = load();
    expect(settings.permissions?.ask ?? []).toEqual([]);
    expect(settings.permissions?.allow).toEqual(ALLOWED.flatMap((p) => [`Bash(${p})`, `PowerShell(${p})`]));
  });
});
