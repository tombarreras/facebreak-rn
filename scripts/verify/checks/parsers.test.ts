import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { firstDepcruiseViolation, firstEslintProblem, firstJestFailure, firstTscError } from './parsers.ts';

const fixtures = join(__dirname, '__fixtures__');
const read = (name: string) => readFileSync(join(fixtures, name), 'utf8');

describe('firstTscError', () => {
  it('returns the first file(line,col): error TSxxxx line', () => {
    expect(firstTscError(read('tsc-output.txt'))).toBe(
      "scripts/verify/main.ts(5,25): error TS2307: Cannot find module './checks/index.ts' or its corresponding type declarations.",
    );
  });

  it('returns undefined when there is no error line', () => {
    expect(firstTscError('everything fine\n')).toBeUndefined();
  });
});

describe('firstEslintProblem', () => {
  it('returns the rule and the repo-relative file of the first error', () => {
    expect(firstEslintProblem(read('eslint-output.txt'), 'C:\\work\\facebreak-rn')).toBe(
      "src/__planted__.ts:2:29 @typescript-eslint/no-unused-vars: 'unused' is assigned a value but never used. Allowed unused vars must match /^_/u",
    );
  });

  it('reports a warning when there are only warnings (--max-warnings 0)', () => {
    const text = '\n/repo/src/a.ts\n  4:1  warning  Unexpected console statement  no-console\n\n✖ 1 problem (0 errors, 1 warning)\n';
    expect(firstEslintProblem(text, '/repo')).toBe('src/a.ts:4:1 no-console: Unexpected console statement');
  });

  it('returns undefined for clean output', () => {
    expect(firstEslintProblem('', '/repo')).toBeUndefined();
  });
});

describe('firstJestFailure', () => {
  it('returns the full name of the first failing test from the JUnit XML', () => {
    expect(firstJestFailure(read('jest-junit.xml'))).toEqual({
      fullName: 'planted > nested > fails on purpose',
      file: 'packages/core/src/__planted__/planted.test.ts',
      message: 'Error: expect(received).toBe(expected) // Object.is equality',
    });
  });

  it('returns undefined when every test passed', () => {
    const xml = '<testsuites><testsuite><testcase classname="a" name="b" time="0"></testcase></testsuite></testsuites>';
    expect(firstJestFailure(xml)).toBeUndefined();
  });

  it('decodes XML entities', () => {
    const xml = '<testcase classname="x &amp; y" name="&quot;q&quot; &lt;3" file="a.ts"><failure>boom</failure></testcase>';
    expect(firstJestFailure(xml)?.fullName).toBe('x & y > "q" <3');
  });
});

describe('firstDepcruiseViolation', () => {
  it('returns <file> imports "<module>" for the first violation', () => {
    const violations = JSON.parse(read('depcruise-output.json')) as unknown[];
    expect(firstDepcruiseViolation(violations)).toBe('packages/core/src/__boundary_probe__.ts imports "../../../src/ui/x"');
  });

  it('returns undefined for no violations', () => {
    expect(firstDepcruiseViolation([])).toBeUndefined();
  });
});
