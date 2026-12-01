// The native library report (009 data-model.md "Native library report", contracts/native-16kb.md).
import type { NativeLibrary, Verdict } from './page-size.ts';

export interface NativeLibraryReport {
  /** The first package inspected (the test APK). */
  readonly package: string;
  /** Every APK/AAB inspected. */
  readonly packages: readonly string[];
  /** ABIs found, sorted. */
  readonly abis: readonly string[];
  readonly libraries: readonly NativeLibrary[];
  readonly verdict: Verdict;
  /** Every problem, in library order; packages with no library first. */
  readonly problems: readonly string[];
}

const byLibrary = (a: NativeLibrary, b: NativeLibrary) =>
  a.source.localeCompare(b.source) || a.package.localeCompare(b.package) || a.abi.localeCompare(b.abi) || a.name.localeCompare(b.name);

export function nativeReport(packages: readonly string[], libraries: readonly NativeLibrary[]): NativeLibraryReport {
  const sorted = [...libraries].sort(byLibrary);
  const empty = packages.filter((p) => !libraries.some((l) => (l.source === 'apk' || l.source === 'aab') && l.package === p));
  const problems = [
    ...empty.map((p) => `no native libraries found in ${p}`),
    ...sorted.filter((l) => l.verdict === 'fail').map((l) => l.problem ?? `${l.name} (${l.abi}): failed`),
  ];
  return {
    package: packages[0] ?? '',
    packages: [...packages],
    abis: [...new Set(libraries.map((l) => l.abi))].sort(),
    libraries: sorted,
    verdict: problems.length > 0 || packages.length === 0 ? 'fail' : 'pass',
    problems: packages.length === 0 ? ['no package to inspect', ...problems] : problems,
  };
}

/** The report as a Markdown table (artifacts/verify/native-16kb/report.md). */
export function nativeReportMarkdown(report: NativeLibraryReport): string {
  const lines = [
    '# native-16kb',
    '',
    `Verdict: **${report.verdict}**. Packages: ${report.packages.map((p) => `\`${p}\``).join(', ') || 'none'}. ABIs: ${report.abis.join(', ') || 'none'}.`,
    '',
  ];
  if (report.problems.length > 0) lines.push('Problems:', '', ...report.problems.map((p) => `- ${p}`), '');
  const notApplicable = report.libraries.filter((l) => l.verdict === 'not-applicable');
  if (notApplicable.length > 0) {
    lines.push('Not applicable (32-bit ABI; 16 KB pages exist only on 64-bit devices):', '', ...notApplicable.map((l) => `- ${l.problem ?? `${l.name} (${l.abi})`}`), '');
  }
  lines.push('| Library | ABI | Source | Origin | Alignment | Storage | Offset aligned | Verdict |', '|---|---|---|---|---|---|---|---|');
  for (const l of report.libraries) {
    const offset = l.offsetAligned === null ? 'n/a' : l.offsetAligned ? 'yes' : 'no';
    lines.push(`| ${l.name} | ${l.abi} | ${l.source} | ${l.origin} | ${l.minAlign} | ${l.storage} | ${offset} | ${l.verdict} |`);
  }
  return `${lines.join('\n')}\n`;
}
