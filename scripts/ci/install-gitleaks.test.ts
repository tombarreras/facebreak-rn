import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import { assetName, GITLEAKS_SHA256, GITLEAKS_VERSION, installGitleaks } from './install-gitleaks.ts';

describe('install-gitleaks', () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'facebreak-gitleaks-'));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('pins gitleaks 8.30.1 with a SHA-256 for linux-x64', () => {
    expect(GITLEAKS_VERSION).toBe('8.30.1');
    expect(GITLEAKS_SHA256['linux-x64']).toMatch(/^[0-9a-f]{64}$/);
    expect(assetName('linux-x64')).toBe('gitleaks_8.30.1_linux_x64.tar.gz');
  });

  it('downloads the pinned release URL for linux-x64', async () => {
    const urls: string[] = [];
    await installGitleaks({
      targetDir: dir,
      platformKey: 'linux-x64',
      download: (url) => {
        urls.push(url);
        return Promise.resolve(new Uint8Array([1, 2, 3]));
      },
      extract: () => undefined,
    }).catch(() => undefined);
    expect(urls).toEqual(['https://github.com/gitleaks/gitleaks/releases/download/v8.30.1/gitleaks_8.30.1_linux_x64.tar.gz']);
  });

  it('refuses to install when the SHA-256 does not match, and leaves nothing to run', async () => {
    await expect(
      installGitleaks({ targetDir: dir, platformKey: 'linux-x64', download: () => Promise.resolve(new Uint8Array([9, 9])), extract: () => undefined }),
    ).rejects.toThrow(/refusing to install gitleaks/);
    expect(existsSync(join(dir, 'gitleaks-8.30.1', 'gitleaks'))).toBe(false);
  });

  it('installs into the given project-local directory, never a global location, when the checksum matches', async () => {
    const archive = new Uint8Array([4, 5, 6]);
    const pins = { 'linux-x64': createHash('sha256').update(archive).digest('hex') };
    const binary = await installGitleaks({
      targetDir: dir,
      platformKey: 'linux-x64',
      pins,
      download: () => Promise.resolve(archive),
      extract: (_a, into) => writeFileSync(join(into, 'gitleaks'), 'bin'),
    });
    expect(binary).toBe(join(resolve(dir), 'gitleaks-8.30.1', 'gitleaks'));
    expect(binary.startsWith(resolve(dir))).toBe(true);
    expect(readdirSync(join(dir, 'gitleaks-8.30.1'))).toEqual(['gitleaks']);
  });
});
