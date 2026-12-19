// golden:record-share (005 T077): turns the share-results.json of a CI golden-share run into the
// committed share references (golden/references/share/<platform>/<case>.png). The device writes
// each composed JPEG exactly as it would be shared; this decodes it and stores the pixels as a
// metadata-free PNG, so the golden-share check compares pixels and never trusts a stored JPEG.
//
//   gh run download <run id> -n verify-android -D <dir>
//   npm run golden:record-share -- --from <dir>
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

import sharp from 'sharp';

import type { ShareReferenceResults } from '@facebreak/core';
import { jpegMetadata, parseShareReferenceResults } from '@facebreak/core';

export const SHARE_RESULTS_NAME = 'share-results.json';

/** Every share-results.json under dir, in a stable order. */
export function findShareResults(dir: string): string[] {
  const found: string[] = [];
  const walk = (at: string): void => {
    for (const name of readdirSync(at).sort()) {
      const path = join(at, name);
      if (statSync(path).isDirectory()) walk(path);
      else if (name === SHARE_RESULTS_NAME) found.push(path);
    }
  };
  walk(dir);
  return found;
}

/** The reference PNG for one case: raw RGBA pixels, no metadata, fixed encoder settings. */
export async function referencePng(jpeg: Buffer): Promise<Buffer> {
  const { data, info } = await sharp(jpeg).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } })
    .png({ compressionLevel: 9, adaptiveFiltering: false, palette: false })
    .toBuffer();
}

export interface RecordedShareReference {
  readonly platform: 'android' | 'ios';
  readonly caseId: string;
  readonly path: string;
}

/** Writes one PNG per case; refuses the whole set if any case carries EXIF or XMP (FR-017). */
export async function recordShareResults(repoRoot: string, results: ShareReferenceResults): Promise<RecordedShareReference[]> {
  if (results.error !== null) throw new Error(`the golden-share run reported an error: ${results.error}`);
  if (results.results.length === 0) throw new Error('the results have no share cases');
  const decoded: { caseId: string; png: Buffer }[] = [];
  for (const entry of results.results) {
    const jpeg = Buffer.from(entry.jpegBase64, 'base64');
    const meta = jpegMetadata(jpeg);
    if (entry.exif || meta.exif || meta.xmp) throw new Error(`${entry.caseId}: the shared image carries EXIF or XMP metadata; refusing to record it`);
    const png = await referencePng(jpeg);
    const { width, height } = await sharp(png).metadata();
    if (width !== entry.width || height !== entry.height) {
      throw new Error(`${entry.caseId}: the JPEG is ${String(width)}x${String(height)}, the results say ${String(entry.width)}x${String(entry.height)}`);
    }
    decoded.push({ caseId: entry.caseId, png });
  }
  const dir = join(repoRoot, 'golden', 'references', 'share', results.platform);
  mkdirSync(dir, { recursive: true });
  return decoded.map(({ caseId, png }) => {
    const path = join(dir, `${caseId}.png`);
    writeFileSync(path, png);
    return { platform: results.platform, caseId, path };
  });
}

/** Records every share-results.json found under from. */
export async function recordShareFrom(repoRoot: string, from: string): Promise<RecordedShareReference[]> {
  if (!existsSync(from)) throw new Error(`${from} does not exist`);
  const files = findShareResults(from);
  if (files.length === 0) throw new Error(`no ${SHARE_RESULTS_NAME} under ${from}`);
  const written: RecordedShareReference[] = [];
  for (const file of files) {
    written.push(...(await recordShareResults(repoRoot, parseShareReferenceResults(JSON.parse(readFileSync(file, 'utf8')) as unknown))));
  }
  return written;
}

if (import.meta.main) {
  const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
  const { values } = parseArgs({ options: { from: { type: 'string' } }, strict: true });
  if (!values.from) {
    console.error('Usage: npm run golden:record-share -- --from <downloaded golden artifact directory>');
    process.exitCode = 2;
  } else {
    recordShareFrom(repoRoot, values.from).then(
      (written) => {
        for (const w of written) console.log(`golden:record-share: wrote golden/references/share/${w.platform}/${w.caseId}.png`);
      },
      (error: unknown) => {
        console.error(`golden:record-share failed: ${error instanceof Error ? error.message : String(error)}`);
        process.exitCode = 1;
      },
    );
  }
}
