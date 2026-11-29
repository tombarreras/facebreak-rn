// Runs the core-boundary rule set through the dependency-cruiser JS API and prints the error
// violations as JSON on stdout: [{ from, to, rule }]. Exit code 0 when it ran (with or without
// violations), 2 when dependency-cruiser itself failed.
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';

export interface BoundaryViolation {
  from: string;
  to: string;
  /** The module name as written in the import, for example "react-native". */
  module: string;
  rule: string;
}

export async function cruiseCore(repoRoot: string): Promise<BoundaryViolation[]> {
  const requireFromRoot = createRequire(join(repoRoot, 'package.json'));
  const ruleSet = requireFromRoot('./.dependency-cruiser.cjs') as {
    forbidden: unknown[];
    options?: Record<string, unknown>;
  };
  const { cruise } = await import('dependency-cruiser');
  const previous = process.cwd();
  process.chdir(repoRoot);
  try {
    const result = await cruise(['packages/core'], {
      ...(ruleSet.options ?? {}),
      validate: true,
      ruleSet: { forbidden: ruleSet.forbidden },
    } as never);
    const output = result.output as unknown as {
      modules: { source: string; dependencies: { resolved: string; module: string }[] }[];
      summary: { violations: { from: string; to: string; rule: { name: string; severity: string } }[] };
    };
    const moduleName = (from: string, to: string) =>
      output.modules.find((m) => m.source === from)?.dependencies.find((d) => d.resolved === to)?.module ?? to;
    return output.summary.violations
      .filter((v) => v.rule.severity === 'error')
      .map((v) => ({ from: v.from, to: v.to, module: moduleName(v.from, v.to), rule: v.rule.name }));
  } finally {
    process.chdir(previous);
  }
}

if (import.meta.main) {
  const root = resolve(process.argv[2] ?? process.cwd());
  cruiseCore(root).then(
    (violations) => {
      process.stdout.write(`${JSON.stringify(violations, null, 2)}\n`);
    },
    (error: unknown) => {
      process.stderr.write(`dependency-cruiser failed: ${String(error)}\n`);
      process.exitCode = 2;
    },
  );
}
