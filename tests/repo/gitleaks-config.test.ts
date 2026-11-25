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
