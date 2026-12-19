// 004 FR-003, FR-021, FR-023 (contracts/test-launch.md § Verify checks): the still screen never writes to
// or reads the shared photo library directly, never sends image bytes anywhere, and the app carries no
// media-library dependency. A failure here is fixed in the scanned code, never in this test.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const repoRoot = join(__dirname, '..', '..');

const SCANNED_DIRS = ['src/ui/still', 'src/adapters/still', 'modules/still-image'];
const SKIPPED_DIRS = new Set(['node_modules', 'build', '.gradle', 'Pods']);
const SCANNED_EXTENSIONS = /\.(ts|tsx|js|jsx|kt|java|swift|m|mm|gradle|podspec|json)$/;

const FORBIDDEN_PATTERNS = ['MediaStore.Images.Media.EXTERNAL_CONTENT_URI', 'MediaStore.insert', 'PHPhotoLibrary', 'UIImageWriteToSavedPhotosAlbum', 'fetch(', 'XMLHttpRequest'] as const;

/** The forbidden patterns that occur in `text`, in list order. */
function forbiddenIn(text: string): string[] {
  return FORBIDDEN_PATTERNS.filter((pattern) => text.includes(pattern));
}

function filesUnder(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    if (SKIPPED_DIRS.has(name)) continue;
    const path = join(dir, name);
    if (statSync(path).isDirectory()) out.push(...filesUnder(path));
    else if (SCANNED_EXTENSIONS.test(name)) out.push(path);
  }
  return out;
}

describe('still privacy scan', () => {
  it('detects every forbidden pattern (self-test)', () => {
    for (const pattern of FORBIDDEN_PATTERNS) {
      expect(forbiddenIn(`const x = 1;\n  ${pattern} something\n`)).toEqual([pattern]);
    }
    expect(forbiddenIn('const uri = MediaStore.Images.Media.EXTERNAL_CONTENT_URI; await fetch(url);')).toEqual(['MediaStore.Images.Media.EXTERNAL_CONTENT_URI', 'fetch(']);
    expect(forbiddenIn('// a clean file: prefetch is not fetch, writeFile is not a library write\nprefetchless();')).toEqual([]);
  });

  it('scans real files in every scanned directory', () => {
    for (const dir of SCANNED_DIRS) expect(filesUnder(join(repoRoot, dir)).length).toBeGreaterThan(0);
  });

  it.each(SCANNED_DIRS)('%s contains no photo-library write and no network call', (dir) => {
    const hits = filesUnder(join(repoRoot, dir)).flatMap((file) => forbiddenIn(readFileSync(file, 'utf8')).map((pattern) => `${relative(repoRoot, file).replace(/\\/g, '/')}: ${pattern}`));
    expect(hits).toEqual([]);
  });

  it('package.json has no expo-media-library dependency', () => {
    const pkg = JSON.parse(readFileSync(join(repoRoot, 'package.json'), 'utf8')) as Record<string, Record<string, string> | undefined>;
    for (const field of ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies']) {
      expect(Object.keys(pkg[field] ?? {})).not.toContain('expo-media-library');
    }
  });
});
