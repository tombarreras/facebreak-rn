import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const repoRoot = resolve(__dirname, '..', '..');
const hook = join(repoRoot, '.githooks', 'pre-push');
const MESSAGE = 'Direct pushes to main are not allowed. Open a pull request.';
const SHA = '1'.repeat(40);
const ZERO = '0'.repeat(40);

/**
 * The POSIX shell git itself uses to run hooks. On Windows, Git for Windows bundles sh.exe, but
 * `sh` is only on PATH in Git Bash (not in PowerShell or cmd), so fall back to git's own copy.
 */
function resolveSh(): string {
  if (process.platform !== 'win32') return 'sh';
  if (!spawnSync('sh', ['-c', 'exit 0']).error) return 'sh';
  const execPath = spawnSync('git', ['--exec-path'], { encoding: 'utf8' }).stdout.trim();
  // <git root>/mingw64/libexec/git-core -> <git root>
  const gitRoot = resolve(execPath, '..', '..', '..');
  const candidate = [join(gitRoot, 'usr', 'bin', 'sh.exe'), join(gitRoot, 'bin', 'sh.exe')].find((p) =>
    existsSync(p),
  );
  if (!candidate) throw new Error(`Cannot find the sh.exe bundled with git (looked under ${gitRoot}).`);
  return candidate;
}

const SH = resolveSh();

function runHook(stdin: string) {
  return spawnSync(SH, [hook, 'origin', 'git@example.invalid:x/y.git'], { input: stdin, encoding: 'utf8' });
}

function git(cwd: string, ...args: string[]) {
  return spawnSync('git', args, { cwd, encoding: 'utf8' });
}

describe('.githooks/pre-push', () => {
  it('rejects a push whose remote ref is refs/heads/main', () => {
    const result = runHook(`refs/heads/feature ${SHA} refs/heads/main ${SHA}\n`);
    expect(result.status).toBe(1);
    expect(result.stderr + result.stdout).toContain(MESSAGE);
  });

  it('rejects main among several refs', () => {
    const result = runHook(
      `refs/heads/feature ${SHA} refs/heads/feature ${ZERO}\nrefs/heads/x ${SHA} refs/heads/main ${ZERO}\n`,
    );
    expect(result.status).toBe(1);
  });

  it('allows a push to a feature branch', () => {
    const result = runHook(`refs/heads/feature ${SHA} refs/heads/feature ${ZERO}\n`);
    expect(result.status).toBe(0);
  });

  it('allows a branch whose name only starts with main', () => {
    const result = runHook(`refs/heads/x ${SHA} refs/heads/maintenance ${ZERO}\n`);
    expect(result.status).toBe(0);
  });

  describe('end to end with a real git push (research A-35)', () => {
    let dir: string;
    let bare: string;
    let clone: string;

    beforeAll(() => {
      dir = mkdtempSync(join(tmpdir(), 'facebreak-prepush-'));
      bare = join(dir, 'remote.git');
      clone = join(dir, 'clone');
      expect(git(dir, 'init', '--bare', '--initial-branch=trunk', bare).status).toBe(0);
      expect(git(dir, 'init', '--initial-branch=work', clone).status).toBe(0);
      mkdirSync(join(clone, 'hooks'));
      copyFileSync(hook, join(clone, 'hooks', 'pre-push'));
      git(clone, 'config', 'core.hooksPath', 'hooks');
      git(clone, 'config', 'user.email', 'test@example.invalid');
      git(clone, 'config', 'user.name', 'Test');
      git(clone, 'config', 'commit.gpgsign', 'false');
      writeFileSync(join(clone, 'file.txt'), 'hello\n');
      git(clone, 'add', 'file.txt');
      expect(git(clone, 'commit', '-m', 'first').status).toBe(0);
    });

    afterAll(() => {
      rmSync(dir, { recursive: true, force: true });
    });

    it('rejects git push <bare> HEAD:main and leaves main absent', () => {
      const push = git(clone, 'push', bare, 'HEAD:main');
      expect(push.status).not.toBe(0);
      expect(push.stderr).toContain(MESSAGE);
      expect(git(bare, 'rev-parse', '--verify', '--quiet', 'refs/heads/main').status).not.toBe(0);
    });

    it('allows git push <bare> HEAD:refs/heads/scratch', () => {
      const push = git(clone, 'push', bare, 'HEAD:refs/heads/scratch');
      expect(push.status).toBe(0);
      expect(git(bare, 'rev-parse', '--verify', '--quiet', 'refs/heads/scratch').status).toBe(0);
    });
  });
});
