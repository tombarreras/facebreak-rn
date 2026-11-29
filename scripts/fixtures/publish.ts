// `npm run fixtures:publish -- --repo <local faces-ml-models checkout>` (research A-14): copies the
// selected fixture PNGs into facebreak-rn-fixtures/ of a local checkout of the private repository
// and prepares a commit there. It never pushes: the maintainer reviews and pushes it.
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

import { parseFixtureManifest } from '@facebreak/core';

export interface PublishOptions {
  readonly repoRoot: string;
  /** Local checkout of tombarreras/faces-ml-models. */
  readonly target: string;
  readonly git?: (args: readonly string[], cwd: string) => { status: number | null; stdout: string; stderr: string };
}

const defaultGit = (args: readonly string[], cwd: string) => {
  const r = spawnSync('git', [...args], { cwd, encoding: 'utf8' });
  return { status: r.status, stdout: r.stdout, stderr: r.stderr };
};

export function publishFixtures(options: PublishOptions): { copied: number; committed: boolean } {
  const git = options.git ?? defaultGit;
  const manifest = parseFixtureManifest(JSON.parse(readFileSync(join(options.repoRoot, 'golden', 'fixtures.manifest.json'), 'utf8')));
  if (!existsSync(join(options.target, '.git'))) throw new Error(`${options.target} is not a git checkout of ${manifest.privateSource.repo}`);
  const destination = join(options.target, ...manifest.privateSource.path.split('/'));
  for (const fixture of manifest.fixtures) {
    const from = join(options.repoRoot, 'fixtures', 'private', ...fixture.file.split('/'));
    if (!existsSync(from)) throw new Error(`missing ${from}: run npm run fixtures:select first`);
    const to = join(destination, ...fixture.file.split('/'));
    mkdirSync(dirname(to), { recursive: true });
    copyFileSync(from, to);
  }
  const add = git(['add', '--', manifest.privateSource.path], options.target);
  if (add.status !== 0) throw new Error(`git add failed: ${add.stderr}`);
  const staged = git(['diff', '--cached', '--quiet'], options.target);
  if (staged.status === 0) return { copied: manifest.fixtures.length, committed: false };
  const message = `Add facebreak-rn golden fixtures (${manifest.fixtures.length} images, selected ${manifest.selectedAt})`;
  const commit = git(['commit', '-m', message], options.target);
  if (commit.status !== 0) throw new Error(`git commit failed: ${commit.stderr}`);
  return { copied: manifest.fixtures.length, committed: true };
}

if (import.meta.main) {
  const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
  const { values } = parseArgs({ options: { repo: { type: 'string' } }, strict: true });
  if (!values.repo) {
    console.error('Usage: npm run fixtures:publish -- --repo <local checkout of tombarreras/faces-ml-models>');
    process.exitCode = 2;
  } else {
    try {
      const result = publishFixtures({ repoRoot, target: resolve(values.repo) });
      console.log(
        result.committed
          ? `fixtures:publish: committed ${result.copied} fixtures in ${values.repo}. Review it, push it, then set source.commit in golden/models.lock.json.`
          : 'fixtures:publish: nothing changed',
      );
    } catch (error) {
      console.error(`fixtures:publish failed: ${error instanceof Error ? error.message : String(error)}`);
      process.exitCode = 1;
    }
  }
}
