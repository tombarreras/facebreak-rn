import { describe, expect, it } from '@jest/globals';

import type { NativeLibrary } from './page-size.ts';
import { nativeReport, nativeReportMarkdown } from './report.ts';

const apk = 'artifacts/build/android/app-test.apk';

function lib(partial: Partial<NativeLibrary>): NativeLibrary {
  return { name: 'liba.so', abi: 'x86_64', source: 'apk', package: apk, origin: 'built from source', minAlign: 16384, storage: 'stored', offsetAligned: true, verdict: 'pass', ...partial };
}

describe('nativeReport', () => {
  it('passes when every library passes, with ABIs sorted', () => {
    const report = nativeReport([apk], [lib({ abi: 'x86_64' }), lib({ abi: 'arm64-v8a', source: 'aar', package: 'a.aar', storage: 'n/a', offsetAligned: null }), lib({ abi: 'armeabi-v7a', source: 'aar', package: 'a.aar' })]);
    expect(report.verdict).toBe('pass');
    expect(report.abis).toEqual(['arm64-v8a', 'armeabi-v7a', 'x86_64']);
    expect(report.package).toBe(apk);
    expect(report.packages).toEqual([apk]);
    expect(report.problems).toEqual([]);
  });

  it('fails when any library fails, listing its problem', () => {
    const report = nativeReport([apk], [lib({}), lib({ name: 'libb.so', verdict: 'fail', problem: 'libb.so (x86_64, built from source): segment alignment 4096 < 16384' })]);
    expect(report.verdict).toBe('fail');
    expect(report.problems).toEqual(['libb.so (x86_64, built from source): segment alignment 4096 < 16384']);
  });

  it('passes when 32-bit libraries are only not-applicable, and notes them in the Markdown', () => {
    const report = nativeReport([apk], [lib({}), lib({ name: 'libjsi.so', abi: 'x86', source: 'aar', package: 'r.aar', minAlign: 4096, storage: 'n/a', offsetAligned: null, verdict: 'not-applicable', problem: 'libjsi.so (x86, g:r:1): segment alignment 4096 < 16384' })]);
    expect(report.verdict).toBe('pass');
    expect(report.problems).toEqual([]);
    const md = nativeReportMarkdown(report);
    expect(md).toContain('Not applicable (32-bit ABI; 16 KB pages exist only on 64-bit devices):');
    expect(md).toContain('- libjsi.so (x86, g:r:1): segment alignment 4096 < 16384');
    expect(md).toContain('| libjsi.so | x86 | aar | built from source | 4096 | n/a | n/a | not-applicable |');
  });

  it('fails a package with no native libraries', () => {
    const report = nativeReport([apk], [lib({ source: 'aar', package: 'a.aar' })]);
    expect(report.verdict).toBe('fail');
    expect(report.problems).toEqual([`no native libraries found in ${apk}`]);
  });

  it('renders a Markdown table with one row per library', () => {
    const md = nativeReportMarkdown(nativeReport([apk], [lib({}), lib({ name: 'libc.so', source: 'aar', package: 'c.aar', storage: 'n/a', offsetAligned: null, origin: 'g:c:1' })]));
    expect(md).toContain('| Library | ABI | Source | Origin | Alignment | Storage | Offset aligned | Verdict |');
    expect(md).toContain('| liba.so | x86_64 | apk | built from source | 16384 | stored | yes | pass |');
    expect(md).toContain('| libc.so | x86_64 | aar | g:c:1 | 16384 | n/a | n/a | pass |');
  });
});
