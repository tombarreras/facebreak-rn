// 005 FR-020, FR-025, FR-027 (research §11): share code never writes to the photo library, never
// sends anything over the network, never logs, never receives shares, and passes nothing to the
// system share sheet besides the image (no message, subject or URL). Test files are not scanned (they
// build offending requests on purpose). A failure here is fixed in the scanned code, never in this test.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const repoRoot = join(__dirname, '..', '..');

const SCANNED_DIRS = ['src/ui/share', 'src/adapters/share', 'modules/share-image', 'packages/core/src/share'];
const SKIPPED_DIRS = new Set(['node_modules', 'build', '.gradle', 'Pods']);
const SCANNED_EXTENSIONS = /\.(ts|tsx|js|jsx|kt|java|swift|m|mm|gradle|podspec|json)$/;
const TEST_FILE = /\.test\.(ts|tsx|js|jsx)$/;

const FORBIDDEN_PATTERNS = [
  'expo-media-library',
  'MediaStore',
  'PHPhotoLibrary',
  'UIImageWriteToSavedPhotosAlbum',
  'fetch(',
  'XMLHttpRequest',
  'WebSocket',
  'console.log',
  'getSharedPayloads',
  'getResolvedSharedPayloadsAsync',
  'useIncomingShare',
] as const;

const SHARE_OPTION = 'shareAsync option';

/** `message`, `subject` or `url` keys in the arguments of a `shareAsync(...)` call. */
function shareAsyncOptions(text: string): string[] {
  const hits: string[] = [];
  for (const call of text.matchAll(/shareAsync\s*\(([\s\S]*?)\)\s*;?/g)) {
    for (const key of (call[1] ?? '').matchAll(/(?:^|[{,\s])['"]?(message|subject|url)['"]?\s*:/g)) hits.push(`${SHARE_OPTION} ${key[1] ?? ''}`);
  }
  return hits;
}

/** The forbidden patterns that occur in `text`, in list order, then any forbidden share option. */
function forbiddenIn(text: string): string[] {
  return [...FORBIDDEN_PATTERNS.filter((pattern) => text.includes(pattern)), ...shareAsyncOptions(text)];
}

function filesUnder(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    if (SKIPPED_DIRS.has(name)) continue;
    const path = join(dir, name);
    if (statSync(path).isDirectory()) out.push(...filesUnder(path));
    else if (SCANNED_EXTENSIONS.test(name) && !TEST_FILE.test(name)) out.push(path);
  }
  return out;
}

describe('share privacy scan', () => {
  it('detects every forbidden pattern (self-test)', () => {
    for (const pattern of FORBIDDEN_PATTERNS) {
      expect(forbiddenIn(`const x = 1;\n  ${pattern} something\n`)).toEqual([pattern]);
    }
    expect(forbiddenIn("await Sharing.shareAsync(uri, { mimeType: 'image/jpeg', message: 'hi' });")).toEqual([`${SHARE_OPTION} message`]);
    expect(forbiddenIn('Sharing.shareAsync(uri, {\n  subject: s,\n  url: u,\n});')).toEqual([`${SHARE_OPTION} subject`, `${SHARE_OPTION} url`]);
    expect(forbiddenIn("shareAsync(uri, { 'url': u })")).toEqual([`${SHARE_OPTION} url`]);
    expect(forbiddenIn('import { File } from "expo-media-library"; console.log(x);')).toEqual(['expo-media-library', 'console.log']);
  });

  it('passes clean code (self-test)', () => {
    expect(forbiddenIn("await Sharing.shareAsync(fileUri, { mimeType, UTI: SHARE_UTI, dialogTitle: chooserTitle });\nprefetchless();\nconst message = 'x';")).toEqual([]);
  });

  it('scans real files in every scanned directory', () => {
    for (const dir of SCANNED_DIRS) expect(filesUnder(join(repoRoot, dir)).length).toBeGreaterThan(0);
  });

  it.each(SCANNED_DIRS)('%s contains no library write, network call, log, incoming share or extra share option', (dir) => {
    const hits = filesUnder(join(repoRoot, dir)).flatMap((file) => forbiddenIn(readFileSync(file, 'utf8')).map((pattern) => `${relative(repoRoot, file).replace(/\\/g, '/')}: ${pattern}`));
    expect(hits).toEqual([]);
  });
});
