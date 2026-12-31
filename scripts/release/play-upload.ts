// `node scripts/release/play-upload.ts <app.aab> <package>` (011 FR-003, FR-007): puts a signed app bundle
// on Google Play's internal testing track through the Play Developer API. Node built-ins only, because it
// runs beside the signing key. The service account JSON comes from PLAY_SERVICE_ACCOUNT_JSON.
import { createSign } from 'node:crypto';
import { appendFileSync, readFileSync } from 'node:fs';

/** The only track this script can publish to. The maintainer promotes builds in Play Console. */
export const TRACK = 'internal';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const API = 'https://androidpublisher.googleapis.com';
const SCOPE = 'https://www.googleapis.com/auth/androidpublisher';

export interface ServiceAccount {
  readonly client_email: string;
  readonly private_key: string;
}

/** Parses the key file. Errors never contain its text. */
export function parseServiceAccount(text: string | undefined): ServiceAccount {
  let value: unknown;
  try {
    value = JSON.parse(text ?? '');
  } catch {
    throw new Error('PLAY_SERVICE_ACCOUNT_JSON is missing or is not JSON');
  }
  const account = value as Partial<ServiceAccount> | null;
  if (typeof account?.client_email !== 'string' || typeof account.private_key !== 'string') throw new Error('PLAY_SERVICE_ACCOUNT_JSON has no client_email or private_key');
  return { client_email: account.client_email, private_key: account.private_key };
}

export function signedJwt(account: ServiceAccount, nowSeconds: number): string {
  const part = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const body = `${part({ alg: 'RS256', typ: 'JWT' })}.${part({ iss: account.client_email, scope: SCOPE, aud: TOKEN_URL, iat: nowSeconds, exp: nowSeconds + 1800 })}`;
  return `${body}.${createSign('RSA-SHA256').update(body).sign(account.private_key, 'base64url')}`;
}

export type Fetch = (url: string, init: { method: string; headers: Record<string, string>; body?: string | Uint8Array<ArrayBuffer> }) => Promise<Response>;

export interface UploadOptions {
  readonly aab: Uint8Array<ArrayBuffer>;
  readonly packageName: string;
  readonly account: ServiceAccount;
  readonly fetch?: Fetch;
  readonly nowSeconds?: number;
}

/** Uploads the bundle, sets it as the internal track's release and commits. Returns its version code. */
export async function uploadToInternal(options: UploadOptions): Promise<number> {
  const http: Fetch = options.fetch ?? ((url, init) => fetch(url, init));
  const call = async (what: string, method: string, url: string, headers: Record<string, string>, body?: string | Uint8Array<ArrayBuffer>): Promise<Record<string, unknown>> => {
    const response = await http(url, { method, headers, ...(body === undefined ? {} : { body }) });
    const text = await response.text();
    if (!response.ok) throw new Error(`${what}: Google Play returned HTTP ${response.status}: ${text.slice(0, 600)}`);
    return text === '' ? {} : (JSON.parse(text) as Record<string, unknown>);
  };

  const assertion = signedJwt(options.account, options.nowSeconds ?? Math.floor(Date.now() / 1000));
  const token = await call('sign in', 'POST', TOKEN_URL, { 'Content-Type': 'application/x-www-form-urlencoded' }, new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }).toString());
  if (typeof token.access_token !== 'string') throw new Error('sign in: no access token in the reply');
  const auth = { Authorization: `Bearer ${token.access_token}` };
  const json = { ...auth, 'Content-Type': 'application/json' };
  const app = `androidpublisher/v3/applications/${encodeURIComponent(options.packageName)}/edits`;

  const edit = await call('start an edit', 'POST', `${API}/${app}`, json, '{}');
  if (typeof edit.id !== 'string') throw new Error('start an edit: no edit id in the reply');
  const editPath = `${app}/${encodeURIComponent(edit.id)}`;
  try {
    const bundle = await call('upload the bundle', 'POST', `${API}/upload/${editPath}/bundles?uploadType=media`, { ...auth, 'Content-Type': 'application/octet-stream' }, options.aab);
    if (typeof bundle.versionCode !== 'number') throw new Error('upload the bundle: no version code in the reply');
    const releases = [{ versionCodes: [String(bundle.versionCode)], status: 'completed' }];
    await call(`set the ${TRACK} track`, 'PUT', `${API}/${editPath}/tracks/${TRACK}`, json, JSON.stringify({ track: TRACK, releases }));
    await call('commit the edit', 'POST', `${API}/${editPath}:commit`, json);
    return bundle.versionCode;
  } catch (error) {
    // An open edit changes nothing in Play; deleting it only tidies up.
    await call('delete the edit', 'DELETE', `${API}/${editPath}`, auth).catch(() => undefined);
    throw error;
  }
}

async function main(): Promise<void> {
  const [file, packageName] = process.argv.slice(2);
  if (!file || !packageName) throw new Error('usage: node scripts/release/play-upload.ts <app.aab> <package>');
  const account = parseServiceAccount(process.env.PLAY_SERVICE_ACCOUNT_JSON);
  const versionCode = await uploadToInternal({ aab: new Uint8Array(readFileSync(file)), packageName, account });
  const summary = `Version code ${versionCode} is on Google Play's ${TRACK} testing track.`;
  console.log(summary);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${summary}\n`);
}

if (import.meta.main) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  });
}
