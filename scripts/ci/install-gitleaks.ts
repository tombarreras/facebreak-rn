// Downloads gitleaks 8.30.1 into a project-local or runner temp directory (never a global
// location, research A-18) and refuses to use it unless its SHA-256 matches the pinned value.
// `node scripts/ci/install-gitleaks.ts [targetDir]` prints the binary path; on GitHub Actions it
// also exports GITLEAKS_BIN through $GITHUB_ENV.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const GITLEAKS_VERSION = '8.30.1';

/** SHA-256 of each release archive, from gitleaks_8.30.1_checksums.txt. */
export const GITLEAKS_SHA256: Readonly<Record<string, string>> = {
  'linux-x64': '551f6fc83ea457d62a0d98237cbad105af8d557003051f41f3e7ca7b3f2470eb',
  'darwin-arm64': 'b40ab0ae55c505963e365f271a8d3846efbc170aa17f2607f13df610a9aeb6a5',
  'windows-x64': 'd29144deff3a68aa93ced33dddf84b7fdc26070add4aa0f4513094c8332afc4e',
};

export function assetName(platformKey: string): string {
  const [os, arch] = platformKey.split('-');
  return os === 'windows' ? `gitleaks_${GITLEAKS_VERSION}_${os}_${arch}.zip` : `gitleaks_${GITLEAKS_VERSION}_${os}_${arch}.tar.gz`;
}

export function platformKey(platform: NodeJS.Platform = process.platform, arch: string = process.arch): string {
  const os = platform === 'win32' ? 'windows' : platform;
  return `${os}-${arch}`;
}

export interface InstallOptions {
  readonly targetDir: string;
  readonly platformKey?: string;
  readonly download?: (url: string) => Promise<Uint8Array>;
  readonly extract?: (archive: string, intoDir: string) => void;
  /** Pinned checksums by platform key (tests only; defaults to GITLEAKS_SHA256). */
  readonly pins?: Readonly<Record<string, string>>;
}

const defaultDownload = async (url: string) => {
  const response = await fetch(url, { redirect: 'follow' });
  if (!response.ok) throw new Error(`download failed: HTTP ${response.status} for ${url}`);
  return new Uint8Array(await response.arrayBuffer());
};

const defaultExtract = (archive: string, intoDir: string) => {
  // On Windows use the system bsdtar (it reads .zip); a Git Bash GNU tar would misread C: paths.
  const tar = process.platform === 'win32' ? join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe') : 'tar';
  const result = spawnSync(tar, ['-xf', archive, '-C', intoDir], { encoding: 'utf8' });
  if (result.status !== 0) throw new Error(`could not extract ${archive}: ${result.stderr}`);
};

/** Where installGitleaks puts the binary for a target directory and platform. */
export function gitleaksBinaryPath(targetDir: string, key: string = platformKey()): string {
  return join(resolve(targetDir, `gitleaks-${GITLEAKS_VERSION}`), key.startsWith('windows') ? 'gitleaks.exe' : 'gitleaks');
}

/** The default project-local install directory used when no target directory is given. */
export function projectLocalDir(repoRoot: string): string {
  return join(repoRoot, 'node_modules', '.cache');
}

/** Installs gitleaks into targetDir and returns the binary path. */
export async function installGitleaks(options: InstallOptions): Promise<string> {
  const key = options.platformKey ?? platformKey();
  const expected = (options.pins ?? GITLEAKS_SHA256)[key];
  if (!expected) throw new Error(`no pinned gitleaks ${GITLEAKS_VERSION} checksum for ${key}`);
  const binary = gitleaksBinaryPath(options.targetDir, key);
  const dir = dirname(binary);
  const name = assetName(key);
  const url = `https://github.com/gitleaks/gitleaks/releases/download/v${GITLEAKS_VERSION}/${name}`;
  const bytes = await (options.download ?? defaultDownload)(url);
  const actual = createHash('sha256').update(bytes).digest('hex');
  if (actual !== expected) {
    throw new Error(`refusing to install gitleaks: ${name} has SHA-256 ${actual}, expected ${expected}`);
  }
  mkdirSync(dir, { recursive: true });
  const archive = join(dir, name);
  writeFileSync(archive, bytes);
  try {
    (options.extract ?? defaultExtract)(archive, dir);
  } finally {
    rmSync(archive, { force: true });
  }
  if (!existsSync(binary)) throw new Error(`gitleaks binary missing after extraction: ${binary}`);
  return binary;
}

if (import.meta.main) {
  const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
  const target = process.argv[2] ?? process.env.RUNNER_TEMP ?? projectLocalDir(repoRoot);
  installGitleaks({ targetDir: target }).then(
    (binary) => {
      console.log(binary);
      if (process.env.GITHUB_ENV) appendFileSync(process.env.GITHUB_ENV, `GITLEAKS_BIN=${binary}\n`);
    },
    (error: unknown) => {
      console.error(error instanceof Error ? error.message : String(error));
      process.exitCode = 1;
    },
  );
}
