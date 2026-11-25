import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { createDeviceGoldenDeps, goldenJobs, runGolden } from './golden-runner';

describe('src/testing-stub/golden-runner.ts', () => {
  it('throws a "not available in production" error from every function', async () => {
    expect(() => goldenJobs()).toThrow(/not available in production/);
    await expect(runGolden()).rejects.toThrow(/not available in production/);
    await expect(createDeviceGoldenDeps()).rejects.toThrow(/not available in production/);
  });

  it('exports the same names as src/testing/golden-runner.ts', () => {
    const names = (file: string) =>
      [...readFileSync(file, 'utf8').matchAll(/^export\s+(?:async\s+)?(?:const|function|class)\s+(\w+)/gm)].map((m) => m[1]).sort();
    expect(names(join(__dirname, 'golden-runner.ts'))).toEqual(names(join(__dirname, '..', 'testing', 'golden-runner.ts')));
  });
});
