// Share files (data-model.md § Files; FR-025, FR-026; research §8). The share image lives only in
// the app's cache, under Paths.cache/share/<token>.jpg; the adapter asks isShareCacheUri before it
// writes or deletes anything, so it can never touch a file outside that folder.
import { isAppCacheUri } from '../still/working-copy.ts';

/** Share images: Paths.cache/share/<token>.jpg (at most one at a time). */
export const SHARE_CACHE_DIR = 'share';

/** The share image of one accepted tap. */
export function shareFileName(token: number): string {
  return `${token}.jpg`;
}

const withSlash = (s: string): string => (s.endsWith('/') ? s : `${s}/`);

/**
 * True only for a file:// URI strictly inside `<cacheRoot>/share/` (a `.part` file included), with no
 * `..` escape. Anything else (another cache folder, content://, ph://, outside the root) is refused.
 */
export function isShareCacheUri(uri: string, cacheRoot: string): boolean {
  if (!isAppCacheUri(uri, cacheRoot)) return false;
  const shareRoot = `${withSlash(cacheRoot)}${SHARE_CACHE_DIR}/`;
  let decoded: string;
  try {
    decoded = decodeURIComponent(uri);
  } catch {
    return false;
  }
  return decoded.startsWith(shareRoot) && decoded.length > shareRoot.length;
}
