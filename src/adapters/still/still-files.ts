// The still screen's files on expo-file-system (004 data-model.md § Working copies; FR-021,
// FR-022). Working copies live in Paths.cache/still/; the picker's copies in Paths.cache/ImagePicker/.
// Nothing outside the app's cache is ever deleted: isAppCacheUri (core) decides.
import { isAppCacheUri, PICKER_CACHE_DIR, STILL_CACHE_DIR, workingCopyName } from '@facebreak/core';
import { Directory, File, Paths } from 'expo-file-system';

/** The app cache directory as a file:// URI. */
export function cacheRootUri(): string {
  return Paths.cache.uri;
}

/** Paths.cache/still/<token>.jpg, as a file:// URI. */
export function workingCopyPath(token: number): string {
  return new File(Paths.cache, STILL_CACHE_DIR, workingCopyName(token)).uri;
}

/**
 * Deletes a file inside the app's cache. Refuses (returns false) anything else, so a user's original
 * can never be deleted (FR-021); a missing file or a failed delete is not an error.
 */
export function deleteFile(uri: string): boolean {
  if (!isAppCacheUri(uri, cacheRootUri())) return false;
  try {
    const file = new File(uri);
    if (file.exists) file.delete();
  } catch {
    // Already gone, or the platform refused: the cold-start sweep removes what is left (FR-022).
  }
  return true;
}

const STILL_DIRS = [STILL_CACHE_DIR, PICKER_CACHE_DIR] as const;

/** Cold start (FR-022): deletes Paths.cache/still/ and Paths.cache/ImagePicker/; errors are ignored. */
export function sweepStillCache(): void {
  for (const name of STILL_DIRS) {
    try {
      const dir = new Directory(Paths.cache, name);
      if (dir.exists) dir.delete();
    } catch {
      // Ignored: the next cold start tries again.
    }
  }
}

function countFiles(dir: Directory): number {
  let n = 0;
  for (const entry of dir.list()) n += entry instanceof Directory ? countFiles(entry) : 1;
  return n;
}

/** Files in Paths.cache/still/ and Paths.cache/ImagePicker/ (test diagnostics `still-cache-files`). */
export function countCacheFiles(): number {
  let n = 0;
  for (const name of STILL_DIRS) {
    try {
      const dir = new Directory(Paths.cache, name);
      if (dir.exists) n += countFiles(dir);
    } catch {
      // A folder that cannot be listed counts as empty.
    }
  }
  return n;
}
