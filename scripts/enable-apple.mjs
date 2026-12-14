// Turns on «Sign in with Apple» in Firebase Authentication (Identity Toolkit admin API)
// for the iOS app's bundle id, with the service account key in GOOGLE_APPLICATION_CREDENTIALS.
// Same as Firebase console → Authentication → Sign-in method → Apple → Enable.
// Usage: node scripts/enable-apple.mjs <projectId> <bundleId>
import { createSign } from 'node:crypto';
import { readFileSync } from 'node:fs';

const [project, bundleId] = process.argv.slice(2);
const key = JSON.parse(readFileSync(process.env.GOOGLE_APPLICATION_CREDENTIALS, 'utf8'));
const b64 = (s) => Buffer.from(s).toString('base64url');

async function accessToken() {
  const now = Math.floor(Date.now() / 1000);
  const head = b64(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claims = b64(
    JSON.stringify({
      iss: key.client_email,
      scope: 'https://www.googleapis.com/auth/cloud-platform',
      aud: key.token_uri || 'https://oauth2.googleapis.com/token',
      iat: now,
      exp: now + 600,
    })
  );
  const sig = createSign('RSA-SHA256').update(`${head}.${claims}`).sign(key.private_key, 'base64url');
  const res = await fetch(key.token_uri || 'https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${head}.${claims}.${sig}` }),
  });
  const body = await res.json();
  if (!body.access_token) throw new Error(`token: ${JSON.stringify(body)}`);
  return body.access_token;
}

const token = await accessToken();
const base = `https://identitytoolkit.googleapis.com/admin/v2/projects/${project}/defaultSupportedIdpConfigs`;
const headers = { authorization: `Bearer ${token}`, 'content-type': 'application/json', 'x-goog-user-project': project };
// Native iOS sign-in only needs the bundle id as the client id (no Services ID, no secret).
const config = { enabled: true, clientId: bundleId, appleSignInConfig: { bundleIds: [bundleId] } };

let res = await fetch(`${base}/apple.com`, { headers });
if (res.status === 404) {
  res = await fetch(`${base}?idpId=apple.com`, { method: 'POST', headers, body: JSON.stringify(config) });
} else if (res.ok) {
  const cur = await res.json();
  const ids = new Set([...(cur.appleSignInConfig?.bundleIds ?? []), bundleId]);
  res = await fetch(`${base}/apple.com?updateMask=enabled,appleSignInConfig.bundleIds`, {
    method: 'PATCH',
    headers,
    body: JSON.stringify({ enabled: true, appleSignInConfig: { bundleIds: [...ids] } }),
  });
}
const out = await res.text();
if (!res.ok) {
  console.log(`::warning::Could not enable Apple sign-in automatically (${res.status}): ${out.slice(0, 400)}`);
  console.log('Enable it by hand: Firebase console → Authentication → Sign-in method → Apple → Enable → Save.');
  process.exit(0);
}
console.log('Apple sign-in is enabled for', bundleId);
