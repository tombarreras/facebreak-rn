// Entry point of `npm run verify` and `npm run verify:fast` (contracts/verify-cli.md).
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { RUNNERS } from './checks/index.ts';
import { runVerify } from './harness.ts';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

if (import.meta.main) {
  runVerify({ argv: process.argv.slice(2), repoRoot, runners: RUNNERS }).then(
    (code) => {
      process.exitCode = code;
    },
    (error: unknown) => {
      process.stderr.write(`verify: ${String(error)}\n`);
      process.exitCode = 2;
    },
  );
}
