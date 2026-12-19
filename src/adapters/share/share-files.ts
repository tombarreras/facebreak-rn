// The share image's files on expo-file-system (005 data-model.md § Files; FR-025, FR-026; research
// §8). Share images live in Paths.cache/share/ only (at most one at a time); nothing outside that
// folder is ever deleted: isShareCacheUri (core) decides.
import { isShareCacheUri, SHARE_CACHE_DIR, shareFileName } from '@facebreak/core';
import { Directory, File, Paths } from 'expo-file-system';

/** Paths.cache/share/<token>.jpg, as a file:// URI. */
export function shareFilePath(token: number): string {
  return new File(Paths.cache, SHARE_CACHE_DIR, shareFileName(token)).uri;
}

function shareDir(): Directory {
  return new Directory(Paths.cache, SHARE_CACHE_DIR);
}

function files(dir: Directory): File[] {
  return dir.list().flatMap((entry) => (entry instanceof Directory ? files(entry) : [entry]));
}

/** Deletes every file in Paths.cache/share/ (a `.part` too); a missing folder or a failed delete is ignored. */
export function clearShareCache(): void {
  try {
    const dir = shareDir();
    if (!dir.exists) return;
    for (const file of files(dir)) {
      try {
        file.delete();
      } catch {
        // The next share or the cold-start sweep tries again.
      }
    }
  } catch {
    // A folder that cannot be listed: the cold-start sweep tries again.
  }
}

function deleteQuietly(uri: string): void {
  try {
    const file = new File(uri);
    if (file.exists) file.delete();
  } catch {
    // Already gone, or the platform refused: the next clear removes what is left.
  }
}

/**
 * Deletes a share image and its `.part` file. Refuses (returns false) any URI outside
 * Paths.cache/share/; "not found" is not an error.
 */
export function deleteShareFile(uri: string): boolean {
  if (!isShareCacheUri(uri, Paths.cache.uri)) return false;
  deleteQuietly(uri);
  deleteQuietly(`${uri}.part`);
  return true;
}

/** Files in Paths.cache/share/ (test diagnostics `share-files`). */
export function countShareFiles(): number {
  try {
    const dir = shareDir();
    return dir.exists ? files(dir).length : 0;
  } catch {
    return 0;
  }
}

/** What the share hook needs from the file system. */
export interface ShareFiles {
  readonly pathFor: (token: number) => string;
  readonly clear: () => void;
  readonly delete: (uri: string) => void;
  readonly count: () => number;
}

export const SHARE_FILES: ShareFiles = {
  pathFor: shareFilePath,
  clear: clearShareCache,
  delete: (uri) => {
    deleteShareFile(uri);
  },
  count: countShareFiles,
};
