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

// The agent may merge a pull request only when the maintainer asks (constitution, Merge gates),
// so every merge prompts the maintainer.
const ASKED = ['gh pr merge*'];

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

    it.each(ASKED)('asks the maintainer before %s', (pattern) => {
      expect(load().permissions?.ask).toContain(`${tool}(${pattern})`);
      expect(load().permissions?.deny).not.toContain(`${tool}(${pattern})`);
    });
  });

  it('allows nothing and asks only about merges', () => {
    const settings = load();
    expect(settings.permissions?.allow ?? []).toEqual([]);
    expect(settings.permissions?.ask).toEqual(ASKED.flatMap((p) => [`Bash(${p})`, `PowerShell(${p})`]));
  });
});
