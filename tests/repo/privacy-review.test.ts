// 007 FR-044, A-28 (T053): every production dependency has been privacy-reviewed. Adding a package to
// `dependencies` without listing it in scripts/licenses/privacy-reviewed.json fails here, so the
// privacy notice and the store declarations are re-checked whenever a dependency is added.
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const repoRoot = resolve(__dirname, '..', '..');

interface ReviewFile {
  reviewed: Record<string, { date: string; note: string }>;
}

function unreviewedDependencies(dependencies: Record<string, string>, review: ReviewFile): string[] {
  return Object.keys(dependencies).filter((name) => !Object.hasOwn(review.reviewed, name));
}

function unreviewedMessage(names: readonly string[]): string {
  return names
    .map((name) => `${name} is a production dependency not in scripts/licenses/privacy-reviewed.json: re-check FR-040 to FR-043 (the privacy notice and the store declarations) and docs/release-checklist.md § Privacy, then add it`)
    .join('\n');
}

describe('privacy review of production dependencies (FR-044)', () => {
  const pkg = JSON.parse(readFileSync(join(repoRoot, 'package.json'), 'utf8')) as { dependencies: Record<string, string> };
  const review = JSON.parse(readFileSync(join(repoRoot, 'scripts', 'licenses', 'privacy-reviewed.json'), 'utf8')) as ReviewFile;

  it('lists every production dependency', () => {
    expect(unreviewedMessage(unreviewedDependencies(pkg.dependencies, review))).toBe('');
  });

  it('every entry has a review date and a note', () => {
    for (const [name, entry] of Object.entries(review.reviewed)) {
      expect({ name, date: /^\d{4}-\d{2}-\d{2}$/.test(entry.date), note: entry.note.length > 0 }).toEqual({ name, date: true, note: true });
    }
  });

  it('names the package and FR-040 to FR-043 when one is missing', () => {
    const message = unreviewedMessage(unreviewedDependencies({ ...pkg.dependencies, 'some-new-sdk': '1.0.0' }, review));
    expect(message).toContain('some-new-sdk');
    expect(message).toContain('FR-040 to FR-043');
  });
});
