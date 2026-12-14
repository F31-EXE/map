/**
 * vkAuth — signs a GrimMap user in with VK ID (Firebase has no VK provider).
 *
 * The phone runs VK ID's OAuth 2.1 + PKCE in the browser and posts here:
 *   { code, deviceId, verifier, state, redirectUri, idToken }
 * where idToken is the phone's current Firebase ID token (usually an anonymous account).
 * We exchange the code with VK (POST id.vk.com/oauth2/auth, as @vkid/sdk does), read the
 * VK user id from VK's answer, and map it to a Firebase uid in `vkLinks/{vkUserId}`:
 *   - first time: the caller's current uid is linked, so its squads and rights stay;
 *   - later (reinstall, new phone): the linked uid comes back (`existing: true`).
 * Answer: { token: <Firebase custom token>, name, existing }.
 *
 * `vkLinks` is not readable or writable by clients (no rule matches it).
 * Deployed by .github/workflows/functions.yml; VK_CLIENT_ID comes from functions/.env.
 */
const { onRequest } = require('firebase-functions/v2/https');
const { defineString } = require('firebase-functions/params');
const admin = require('firebase-admin');

admin.initializeApp();

const VK_CLIENT_ID = defineString('VK_CLIENT_ID');
// Runs as the Firebase Admin SDK service account: it may sign custom tokens.
const RUN_AS = defineString('RUN_AS');
const REDIRECTS = ['https://f31-exe.github.io/map/vk.html'];

async function vkPost(path, query, body) {
  const url = `https://id.vk.com/oauth2/${path}?${new URLSearchParams(query)}`;
  const res = await fetch(url, { method: 'POST', body: new URLSearchParams(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.error) {
    const err = new Error(data.error_description || data.error || `VK ${res.status}`);
    err.vk = true;
    throw err;
  }
  return data;
}

exports.vkAuth = onRequest(
  { region: 'europe-west1', cors: true, serviceAccount: RUN_AS, maxInstances: 5, memory: '256MiB', timeoutSeconds: 30 },
  async (req, res) => {
    if (req.method !== 'POST') {
      res.status(405).json({ error: 'POST only' });
      return;
    }
    const { code, deviceId, verifier, state, redirectUri, idToken } = req.body || {};
    if (![code, deviceId, verifier, state, idToken].every((v) => typeof v === 'string' && v.length > 0 && v.length < 4096)) {
      res.status(400).json({ error: 'Неполный запрос' });
      return;
    }
    if (!REDIRECTS.includes(redirectUri)) {
      res.status(400).json({ error: 'Неизвестный адрес возврата' });
      return;
    }
    let caller;
    try {
      caller = await admin.auth().verifyIdToken(idToken);
    } catch {
      res.status(401).json({ error: 'Войдите в приложение заново' });
      return;
    }
    const clientId = VK_CLIENT_ID.value();
    let vkUser;
    let name = null;
    try {
      const tok = await vkPost(
        'auth',
        { grant_type: 'authorization_code', redirect_uri: redirectUri, client_id: clientId, code_verifier: verifier, state, device_id: deviceId },
        { code }
      );
      if (tok.state && tok.state !== state) throw Object.assign(new Error('state mismatch'), { vk: true });
      vkUser = String(tok.user_id || '');
      if (!vkUser) throw Object.assign(new Error('VK не вернул пользователя'), { vk: true });
      const info = await vkPost('user_info', { client_id: clientId }, { access_token: tok.access_token }).catch(() => null);
      name = info?.user?.first_name || null;
    } catch (e) {
      res.status(e.vk ? 400 : 500).json({ error: `ВК не подтвердил вход: ${e.message}` });
      return;
    }

    const db = admin.firestore();
    const ref = db.collection('vkLinks').doc(vkUser);
    const uid = await db.runTransaction(async (t) => {
      const snap = await t.get(ref);
      if (snap.exists) return snap.data().uid;
      t.set(ref, { uid: caller.uid, at: admin.firestore.FieldValue.serverTimestamp() });
      return caller.uid;
    });
    // The linked account may have been deleted («Удалить мои данные»): start it again.
    try {
      await admin.auth().getUser(uid);
    } catch {
      await admin.auth().createUser({ uid }).catch(() => {});
    }
    const token = await admin.auth().createCustomToken(uid, { vk: vkUser });
    res.json({ token, name, existing: uid !== caller.uid });
  }
);
