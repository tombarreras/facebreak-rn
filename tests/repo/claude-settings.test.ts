import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const repoRoot = resolve(__dirname, '..', '..');

// Patterns from contracts/ci-gate.md, Repository protection.
const PATTERNS = [
  'git push origin main*',
  'git push * main*',
  'git push *:main*',
  'git push --force*',
  'git push -f*',
  'git push --force-with-lease*',
  'gh pr merge*',
];

interface Settings {
  permissions?: { deny?: string[]; allow?: string[]; ask?: string[] };
}

function load(): Settings {
  return JSON.parse(readFileSync(join(repoRoot, '.claude', 'settings.json'), 'utf8')) as Settings;
}

describe('.claude/settings.json', () => {
  it.each(PATTERNS)('denies Bash(%s)', (pattern) => {
    expect(load().permissions?.deny).toContain(`Bash(${pattern})`);
  });

  it.each(PATTERNS)('denies PowerShell(%s)', (pattern) => {
    expect(load().permissions?.deny).toContain(`PowerShell(${pattern})`);
  });

  it('only adds deny rules', () => {
    const settings = load();
    expect(settings.permissions?.allow ?? []).toEqual([]);
    expect(settings.permissions?.ask ?? []).toEqual([]);
  });
});
