// 006 research §12 (FR-003, FR-019, FR-032; tasks T023): the store module never consumes, resets or
// grants a purchase; no IAP package is a dependency; the premium product ID is written in one place;
// no Play public key is committed; premium code makes no network call besides the store module.
// Test files are not scanned (they build offending values on purpose). A failure here is fixed in the
// scanned code, never in this test.
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

const repoRoot = join(__dirname, '..', '..');

const SKIPPED_DIRS = new Set(['node_modules', 'build', '.gradle', 'Pods']);
const TEST_FILE = /(\.test\.(ts|tsx|js|jsx)$)|(^mock\.ts$)|(^test-data\.ts$)/;
const SOURCE = /\.(ts|tsx|js|jsx|kt|java|swift|m|mm|gradle|podspec)$/;

function filesUnder(dir: string, extensions = SOURCE): string[] {
  const root = join(repoRoot, dir);
  if (!existsSync(root)) return [];
  const out: string[] = [];
  const walk = (current: string) => {
    for (const name of readdirSync(current)) {
      if (SKIPPED_DIRS.has(name)) continue;
      const path = join(current, name);
      if (statSync(path).isDirectory()) walk(path);
      else if (extensions.test(name) && !TEST_FILE.test(name)) out.push(path);
    }
  };
  walk(root);
  return out;
}

const rel = (path: string) => relative(repoRoot, path).split(sep).join('/');

/** Store calls that consume, reset, refund or grant (Play Billing and StoreKit test APIs). */
const FORBIDDEN_STORE_CALLS = ['consumeAsync', 'consumePurchase', 'ConsumeParams', 'SKTestSession', 'clearTransactions', 'resetToDefaultState', 'beginRefundRequest', 'refundRequestSheet'] as const;

function forbiddenStoreCalls(text: string): string[] {
  return FORBIDDEN_STORE_CALLS.filter((call) => text.includes(call));
}

/** A product ID written as the literal 'premium' (not the EntitlementStatus value). */
const PRODUCT_ID_LITERAL =
  /(PRODUCT_ID\s*=\s*['"`]premium['"`])|(productId\s*[:=]\s*['"`]premium['"`])|(setProductId\(\s*"premium"\s*\))|(products\(for:\s*\[\s*"premium"\s*\]\))|((loadProduct|purchase)\(\s*['"`]premium['"`]\s*\))/;

/** A base64 DER RSA public key (Play Console keys start with MIIB/MIIC). */
const RSA_PUBLIC_KEY = /MII[BC][A-Za-z0-9+/]{200,}={0,2}/;

const IAP_PACKAGE = /(^|[/-])(iap|billing|purchases|in-app-purchase|storekit)([/-]|$)/i;

const NETWORK = ['fetch(', 'XMLHttpRequest', 'WebSocket', 'axios', "from 'http", 'EventSource'] as const;

describe('premium privacy scan (self-tests)', () => {
  it('detects every forbidden store call', () => {
    for (const call of FORBIDDEN_STORE_CALLS) expect(forbiddenStoreCalls(`x.${call}(params)`)).toEqual([call]);
  });

  it('detects a product ID literal but not the entitlement status', () => {
    expect(PRODUCT_ID_LITERAL.test("export const PREMIUM_PRODUCT_ID = 'premium';")).toBe(true);
    expect(PRODUCT_ID_LITERAL.test("{ productId: 'premium' }")).toBe(true);
    expect(PRODUCT_ID_LITERAL.test('Product.products(for: ["premium"])')).toBe(true);
    expect(PRODUCT_ID_LITERAL.test(".setProductId(\"premium\")")).toBe(true);
    expect(PRODUCT_ID_LITERAL.test("if (status === 'premium') return;")).toBe(false);
  });

  it('detects a base64 RSA public key and IAP package names', () => {
    expect(RSA_PUBLIC_KEY.test(`key = "MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEA${'A'.repeat(300)}"`)).toBe(true);
    expect(RSA_PUBLIC_KEY.test('MIIB short')).toBe(false);
    for (const name of ['expo-iap', 'react-native-iap', 'react-native-purchases', 'cordova-plugin-purchases', 'some-billing-lib']) expect(IAP_PACKAGE.test(name)).toBe(true);
    for (const name of ['expo-sharing', 'react-native-screens', 'expo-file-system']) expect(IAP_PACKAGE.test(name)).toBe(false);
  });
});

describe('premium privacy scan', () => {
  it('the store module exists and never consumes, resets, refunds or grants a purchase (FR-032)', () => {
    const files = filesUnder('modules/store-billing');
    expect(files.map(rel)).toEqual(
      expect.arrayContaining([
        'modules/store-billing/android/src/main/java/expo/modules/storebilling/StoreBillingModule.kt',
        'modules/store-billing/android/src/main/java/expo/modules/storebilling/PurchaseSignature.kt',
        'modules/store-billing/ios/StoreBillingModule.swift',
        'modules/store-billing/index.ts',
      ]),
    );
    const hits = files.flatMap((file) => forbiddenStoreCalls(readFileSync(file, 'utf8')).map((call) => `${rel(file)}: ${call}`));
    expect(hits).toEqual([]);
  });

  it('no IAP npm package is a dependency (FR-003, research §1)', () => {
    const pkg = JSON.parse(readFileSync(join(repoRoot, 'package.json'), 'utf8')) as Record<string, Record<string, string> | undefined>;
    const names = ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies'].flatMap((field) => Object.keys(pkg[field] ?? {}));
    expect(names.filter((name) => IAP_PACKAGE.test(name))).toEqual([]);
  });

  it("'premium' is written as a product ID only in packages/core/src/premium/constants.ts", () => {
    const files = ['src', 'app', 'modules', 'packages/core/src'].flatMap((dir) => filesUnder(dir));
    const hits = files.filter((file) => PRODUCT_ID_LITERAL.test(readFileSync(file, 'utf8'))).map(rel);
    expect(hits).toEqual(['packages/core/src/premium/constants.ts']);
  });

  it('no tracked file contains a base64 RSA public key (FR-019)', () => {
    let tracked: string[];
    try {
      tracked = execFileSync('git', ['ls-files', '-z'], { cwd: repoRoot, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).split('\0').filter(Boolean);
    } catch {
      tracked = [...filesUnder('.', /\.(ts|tsx|js|json|md|kt|swift|gradle|xml|yaml|yml|properties)$/)].map(rel);
    }
    const text = tracked.filter((file) => /\.(ts|tsx|js|cjs|mjs|json|md|kt|java|swift|gradle|xml|yaml|yml|properties|plist|txt|toml)$/.test(file) && existsSync(join(repoRoot, file)));
    const hits = text.filter((file) => RSA_PUBLIC_KEY.test(readFileSync(join(repoRoot, file), 'utf8')));
    expect(hits).toEqual([]);
  });

  it('premium code makes no network call besides the store module (FR-003)', () => {
    const files = ['src/adapters/store', 'src/ui/premium', 'packages/core/src/premium', 'modules/store-billing'].flatMap((dir) => filesUnder(dir));
    expect(files.length).toBeGreaterThan(0);
    const hits = files.flatMap((file) => {
      const text = readFileSync(file, 'utf8');
      return NETWORK.filter((pattern) => text.includes(pattern)).map((pattern) => `${rel(file)}: ${pattern}`);
    });
    expect(hits).toEqual([]);
  });
});
