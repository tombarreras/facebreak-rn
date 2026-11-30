// 16 KB page-size verdicts for one native library (009 FR-001 - FR-003, contracts/native-16kb.md,
// data-model.md "NativeLibrary").
import type { ElfLoadInfo } from './elf.ts';
import type { ZipEntry } from './zip.ts';
import { ZIP_STORED } from './zip.ts';

export const PAGE_16K = 16384;

export type NativeAbi = 'arm64-v8a' | 'armeabi-v7a' | 'x86' | 'x86_64';
export const NATIVE_ABIS: readonly NativeAbi[] = ['arm64-v8a', 'armeabi-v7a', 'x86', 'x86_64'];
/** apk/aab: a package; aar: a resolved Android dependency; npm: a prebuilt .so in an npm package's android/ folder. */
export type NativeSource = 'apk' | 'aab' | 'aar' | 'npm';
export type Verdict = 'pass' | 'fail';
/**
 * A library's verdict. `not-applicable`: a 32-bit library (armeabi-v7a, x86) that misses a 16 KB rule.
 * Android runs with 16 KB pages only on 64-bit devices (Play's 16 KB requirement and the NDK's
 * check_elf_alignment.sh cover arm64-v8a and x86_64 only), so 32-bit libraries are listed and must be
 * valid ELF, but a 16 KB rule they miss is never a failure (research A-34).
 */
export type LibraryVerdict = Verdict | 'not-applicable';
/** ABIs whose devices can run with 16 KB pages. */
export const SIXTEEN_KB_ABIS: readonly NativeAbi[] = ['arm64-v8a', 'x86_64'];

export interface NativeLibrary {
  /** File name, e.g. libtensorflowlite_jni.so. */
  readonly name: string;
  readonly abi: string;
  readonly source: NativeSource;
  /** Repo-relative path of the APK/AAB or the AAR path it was read from. */
  readonly package: string;
  /** Dependency group:name:version, npm package, or `built from source`. */
  readonly origin: string;
  /** Smallest p_align over PT_LOAD segments (0 when the ELF could not be read). */
  readonly minAlign: number;
  readonly storage: 'stored' | 'deflated' | 'n/a';
  /** Data offset % 16384 == 0 (null inside AARs). */
  readonly offsetAligned: boolean | null;
  readonly verdict: LibraryVerdict;
  /** The first problem, in the contract's words. */
  readonly problem?: string;
}

export interface JudgeInput {
  readonly name: string;
  readonly abi: string;
  readonly source: NativeSource;
  readonly origin: string;
  /** The parsed ELF, or the error that parsing it raised. */
  readonly elf: ElfLoadInfo | Error;
  /** The library's entry in the APK or AAB (storage rules apply only there). */
  readonly entry?: ZipEntry;
  /** The package or AAR it was read from. */
  readonly package: string;
}

/** `lib/<abi>/<name>.so` (APK), `base/lib/<abi>/…` (AAB) or `jni/<abi>/…` (AAR) → abi and name. */
export function nativeLibraryPath(path: string): { readonly abi: string; readonly name: string } | undefined {
  const match = /^(?:base\/)?(?:lib|jni)\/([^/]+)\/([^/]+\.so)$/.exec(path);
  return match?.[1] && match[2] ? { abi: match[1], name: match[2] } : undefined;
}

export function judgeLibrary(input: JudgeInput): NativeLibrary {
  const { name, abi, source, origin, elf, entry } = input;
  const inPackage = source === 'apk' || source === 'aab';
  const storage = inPackage && entry ? (entry.method === ZIP_STORED ? 'stored' : 'deflated') : 'n/a';
  const offsetAligned = inPackage && entry ? entry.dataOffset % PAGE_16K === 0 : null;
  const base = { name, abi, source, package: input.package, origin, storage, offsetAligned } as const;
  if (elf instanceof Error) {
    return { ...base, minAlign: 0, verdict: 'fail', problem: `${name} (${abi}): not a valid ELF file` };
  }
  const minAlign = elf.loadAligns.length > 0 ? Math.min(...elf.loadAligns) : 0;
  const who = `${name} (${abi}, ${origin})`;
  let problem: string | undefined;
  if (elf.loadAligns.length === 0) problem = `${who}: no PT_LOAD segment`;
  else if (minAlign < PAGE_16K) problem = `${who}: segment alignment ${minAlign} < ${PAGE_16K}`;
  else if (storage === 'deflated') problem = `${who}: stored compressed in ${input.package}; cannot be loaded in place`;
  else if (offsetAligned === false && entry) problem = `${who}: zip offset ${entry.dataOffset} is not 16 KB-aligned in ${input.package}`;
  if (!problem) return { ...base, minAlign, verdict: 'pass' };
  const applies = (SIXTEEN_KB_ABIS as readonly string[]).includes(abi);
  return { ...base, minAlign, verdict: applies ? 'fail' : 'not-applicable', problem };
}
