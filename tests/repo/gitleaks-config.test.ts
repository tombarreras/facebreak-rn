// .gitleaks.toml is checked as text: no TOML parser is added (research A-28).
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const text = readFileSync(join(resolve(__dirname, '..', '..'), '.gitleaks.toml'), 'utf8');

/** The `path = '''...'''` regexes of the [[rules]] blocks. */
function pathRules(): RegExp[] {
  return [...text.matchAll(/\[\[rules\]\][\s\S]*?path\s*=\s*'''([^']+)'''/g)].map((m) => {
    const source = m[1] ?? '';
    return source.startsWith('(?i)') ? new RegExp(source.slice(4), 'i') : new RegExp(source);
  });
}

const flagged = (path: string) => pathRules().some((r) => r.test(path));

describe('.gitleaks.toml (research A-23)', () => {
  it('extends the default rules', () => {
    expect(text).toMatch(/\[extend\]\s*\n\s*useDefault\s*=\s*true/);
  });

  it.each([
    'android/app/upload.jks',
    'release.keystore',
    'certs/dist.p12',
    'AuthKey_ABC123.p8',
    'profiles/App.mobileprovision',
    '.env',
    '.env.production',
    'config/.env.local',
    'google-services.json',
    'ios/GoogleService-Info.plist',
  ])('has a path rule for %s', (path) => {
    expect(flagged(path)).toBe(true);
  });

  it.each(['src/env.ts', 'README.md', 'app.config.ts', 'environment.md', 'golden/models.lock.json'])('does not flag %s', (path) => {
    expect(flagged(path)).toBe(false);
  });
});

/** The `paths = [...]` regexes of the [[allowlists]] blocks. */
function allowlistPaths(): RegExp[] {
  const blocks = [...text.matchAll(/\[\[allowlists\]\][\s\S]*?paths\s*=\s*\[([\s\S]*?)\]\s*(?:\n\[|$)/g)];
  return blocks.flatMap((b) => [...(b[1] ?? '').matchAll(/'''([^']+)'''/g)].map((m) => new RegExp(m[1] ?? '')));
}

const allowed = (path: string) => allowlistPaths().some((r) => r.test(path));

// The secrets check scans "." from the repo root, so gitleaks reports repo-relative paths
// (scripts/verify/checks/secrets.ts); the allowlist is written for those.
describe('.gitleaks.toml allowlist (repo-relative paths)', () => {
  it.each([
    'android/app/debug.keystore',
    'ios/Pods/x.p12',
    'node_modules/pkg/a.keystore',
    'artifacts/verify/gitleaks-dir.json',
    'packages/core/build/index.js',
    '.claude/settings.local.json',
    'assets/models/AgeModel.tflite',
    'fixtures/private/model/a.jpg',
  ])('allowlists the gitignored path %s', (path) => {
    expect(allowed(path)).toBe(true);
  });

  it.each(['src/release.keystore', 'scripts/android/upload.jks', 'src/ios/key.p8', 'app.config.ts'])('does not allowlist %s', (path) => {
    expect(allowed(path)).toBe(false);
  });
});
