import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { driftReport, gitSources } from './drift.ts';

const fixture = (name: string) => readFileSync(join(__dirname, '__fixtures__', 'drift', name), 'utf8');
const JAW = 'golden/references/pipeline/JawModel5.json';
const NEW = 'golden/references/pipeline/GenderModel2.json';

describe('golden:drift (010 R-2, contracts/recording-round.md)', () => {
  it('lists moved values per file as Markdown and ends with the summary line', () => {
    const report = driftReport({ changedFiles: [JAW], readBefore: () => fixture('before.json'), readAfter: () => fixture('after.json') });
    expect(report.exitCode).toBe(0);
    expect(report.markdown).toBe(
      [
        `### ${JAW}`,
        '',
        '- jaw/pipeline-01: score Round 0.3 -> 0.25 (-0.05)',
        '- jaw/pipeline-01: score Square 0.7 -> 0.75 (+0.05)',
        '',
        '2 values moved by more than 0.02 in 1 file',
      ].join('\n'),
    );
  });

  it('compares an added file against nothing', () => {
    const after = fixture('after.json');
    const report = driftReport({ changedFiles: [NEW], readBefore: () => null, readAfter: () => after });
    expect(report.exitCode).toBe(0);
    expect(report.markdown).toContain(`### ${NEW} (new file)`);
    expect(report.markdown).toContain('- jaw/pipeline-01: added - -> Square');
    expect(report.markdown).toContain('2 values moved by more than 0.02 in 1 file');
  });

  it('prints the no-drift line when nothing moved, and honours --tolerance', () => {
    const report = driftReport({ changedFiles: [JAW], readBefore: () => fixture('before.json'), readAfter: () => fixture('after.json') }, 0.1);
    expect(report).toMatchObject({ exitCode: 0, markdown: 'no value moved by more than 0.1' });
    const none = driftReport({ changedFiles: [], readBefore: () => null, readAfter: () => null });
    expect(none.markdown).toBe('no value moved by more than 0.02');
  });

  it('ignores files outside golden/references', () => {
    const report = driftReport({ changedFiles: ['golden/fixtures.manifest.json'], readBefore: () => '{', readAfter: () => '{' });
    expect(report).toMatchObject({ exitCode: 0, markdown: 'no value moved by more than 0.02' });
  });

  it('exits 1 naming the file when a reference is unreadable or invalid', () => {
    const unreadable = driftReport({ changedFiles: [JAW], readBefore: () => fixture('before.json'), readAfter: () => '{ not json' });
    expect(unreadable.exitCode).toBe(1);
    expect(unreadable.markdown).toContain(`${JAW} (working tree) is not readable JSON`);
    const invalid = driftReport({ changedFiles: [JAW], readBefore: () => fixture('invalid.json'), readAfter: () => fixture('after.json') });
    expect(invalid.exitCode).toBe(1);
    expect(invalid.markdown).toContain(`${JAW} (base) is not a valid reference file`);
  });

  it('reads changed and untracked files from git and the base version with git show', () => {
    const calls: string[][] = [];
    const git = (args: string[]) => {
      calls.push(args);
      if (args[0] === 'diff') return `${JAW}\n`;
      if (args[0] === 'ls-files') return `${NEW}\n`;
      if (args[0] === 'show' && args[1] === `origin/main:${JAW}`) return fixture('before.json');
      throw new Error('fatal: path does not exist');
    };
    const sources = gitSources('/repo', 'origin/main', git);
    expect(sources.changedFiles).toEqual([JAW, NEW]);
    expect(sources.readBefore(JAW)).toBe(fixture('before.json'));
    expect(sources.readBefore(NEW)).toBeNull();
    expect(calls[0]).toEqual(['diff', '--name-only', 'origin/main', '--', 'golden/references/']);
  });
});
