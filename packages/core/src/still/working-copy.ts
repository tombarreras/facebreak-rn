// Working-copy rules (data-model.md § Working copies; FR-021, FR-022). The adapter asks these before
// it deletes anything, so it can never delete a file outside the app's cache.

/** Working copies: Paths.cache/still/<token>.jpg. */
export const STILL_CACHE_DIR = 'still';
/** expo-image-picker's cache folder on both platforms (research A-14). */
export const PICKER_CACHE_DIR = 'ImagePicker';

export function workingCopyName(token: number): string {
  return `${token}.jpg`;
}

const withSlash = (s: string): string => (s.endsWith('/') ? s : `${s}/`);

/** True only for a file:// URI strictly inside `cacheRoot` (a file:// URI), with no `..` escape. */
export function isAppCacheUri(uri: string, cacheRoot: string): boolean {
  if (!uri.startsWith('file://') || !cacheRoot.startsWith('file://')) return false;
  let decoded: string;
  try {
    decoded = decodeURIComponent(uri);
  } catch {
    return false;
  }
  if (decoded.split('/').some((part) => part === '..' || part === '.')) return false;
  const root = withSlash(cacheRoot);
  return decoded.startsWith(root) && decoded.length > root.length;
}
