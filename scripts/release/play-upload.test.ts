import { createVerify, generateKeyPairSync } from 'node:crypto';

import type { Fetch } from './play-upload.ts';
import { parseServiceAccount, signedJwt, TRACK, uploadToInternal } from './play-upload.ts';

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048, publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
const account = { client_email: 'release@example.iam.gserviceaccount.com', private_key: privateKey };
const aab = new Uint8Array([1, 2, 3]);

function fakePlay(fail?: (url: string) => boolean) {
  const calls: { method: string; url: string; body: unknown; headers: Record<string, string> }[] = [];
  const fetch: Fetch = (url, init) => {
    calls.push({ method: init.method, url, body: init.body, headers: init.headers });
    if (fail?.(url)) return Promise.resolve(new Response('{"error":"denied"}', { status: 403 }));
    const reply = url.includes('oauth2') ? { access_token: 'token' } : url.includes('/upload/') ? { versionCode: 107 } : { id: 'edit1' };
    return Promise.resolve(new Response(JSON.stringify(reply)));
  };
  return { calls, fetch };
}

describe('play-upload (011 FR-003, FR-007)', () => {
  it('signs a JWT that the service account key verifies', () => {
    const [header, claims, signature] = signedJwt(account, 1000).split('.') as [string, string, string];
    expect(createVerify('RSA-SHA256').update(`${header}.${claims}`).verify(publicKey, signature, 'base64url')).toBe(true);
    expect(JSON.parse(Buffer.from(claims, 'base64url').toString())).toMatchObject({ iss: account.client_email, aud: 'https://oauth2.googleapis.com/token', iat: 1000, exp: 2800 });
  });

  it('uploads the bundle to the internal track and commits', async () => {
    const { calls, fetch } = fakePlay();
    await expect(uploadToInternal({ aab, packageName: 'a.b', account, fetch })).resolves.toBe(107);
    expect(calls.map((c) => `${c.method} ${c.url.replace(/^https:\/\/[^/]+\//, '')}`)).toEqual([
      'POST token',
      'POST androidpublisher/v3/applications/a.b/edits',
      'POST upload/androidpublisher/v3/applications/a.b/edits/edit1/bundles?uploadType=media',
      'PUT androidpublisher/v3/applications/a.b/edits/edit1/tracks/internal',
      'POST androidpublisher/v3/applications/a.b/edits/edit1:commit',
    ]);
    expect(calls[2]?.body).toBe(aab);
    expect(JSON.parse(String(calls[3]?.body))).toEqual({ track: 'internal', releases: [{ versionCodes: ['107'], status: 'completed' }] });
    expect(TRACK).toBe('internal');
  });

  it('deletes the edit and never commits when a step fails', async () => {
    const { calls, fetch } = fakePlay((url) => url.includes('/tracks/'));
    await expect(uploadToInternal({ aab, packageName: 'a.b', account, fetch })).rejects.toThrow(/internal track: Google Play returned HTTP 403/);
    expect(calls.at(-1)?.method).toBe('DELETE');
    expect(calls.some((c) => c.url.endsWith(':commit'))).toBe(false);
  });

  it('refuses a bad service account without showing its text', () => {
    expect(() => parseServiceAccount(undefined)).toThrow(/missing or is not JSON/);
    expect(() => parseServiceAccount('hunter2')).toThrow(expect.not.objectContaining({ message: expect.stringContaining('hunter2') as string }) as Error);
    expect(() => parseServiceAccount('{"client_email":"x"}')).toThrow(/no client_email or private_key/);
    expect(parseServiceAccount(JSON.stringify({ ...account, extra: 1 }))).toEqual(account);
  });
});
