import * as Crypto from 'expo-crypto';
import * as WebBrowser from 'expo-web-browser';
import {
  linkWithCredential,
  OAuthProvider,
  signInWithCredential,
  signInWithCustomToken,
  type AuthCredential,
  type User,
} from 'firebase/auth';
import { Platform } from 'react-native';

import { firebaseAuth } from '../lib/firebase';

/**
 * Sign-in that survives reinstalling: Apple (iPhone/iPad) and VK ID (everywhere).
 *
 * The first sign-in is LINKED to the current anonymous account, so its uid — squads,
 * ownership, friends — stays as it is. After a reinstall the phone starts with a fresh
 * anonymous account; signing in again switches back to the original uid (`switched`),
 * and the caller restores the squad from the user card (`users/{uid}.teamId`).
 *
 * Apple: native sheet (expo-apple-authentication) → Firebase `apple.com` credential.
 * VK: VK ID OAuth 2.1 with PKCE in the browser, redirect through public/vk.html back to
 * grimmap://vk; the code goes to the `vkAuth` Cloud Function (functions/src/index.ts),
 * which exchanges it with VK and answers with a Firebase custom token for the linked uid.
 */

export type SignInResult = { uid: string; switched: boolean; name: string | null };

/** VK ID app «GrimMap» (id.vk.com business cabinet); public, like the Firebase web config. */
export const VK_CLIENT_ID = process.env.EXPO_PUBLIC_VK_CLIENT_ID || '54966258';
/** Cloud Function URL (functions: vkAuth). */
const VK_AUTH_URL =
  process.env.EXPO_PUBLIC_VK_AUTH_URL ??
  `https://europe-west1-${process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID ?? ''}.cloudfunctions.net/vkAuth`;
/** VK sends the user back here (listed as a trusted redirect in the VK ID app). */
export const VK_REDIRECT = 'https://f31-exe.github.io/map/vk.html';

export const vkAvailable = !!VK_CLIENT_ID;

export async function appleAvailable(): Promise<boolean> {
  if (Platform.OS !== 'ios') return false;
  const Apple = await import('expo-apple-authentication');
  return Apple.isAvailableAsync().catch(() => false);
}

function current(): User {
  const u = firebaseAuth().currentUser;
  if (!u) throw new Error('Нет связи с сервером');
  return u;
}

function code(e: unknown): string {
  return (e as { code?: string })?.code ?? '';
}

/** Link to the current account, or — if this login already belongs to another — switch to it. */
async function linkOrSwitch(cred: AuthCredential, name: string | null, beforeSwitch: () => Promise<void>): Promise<SignInResult> {
  const before = current();
  try {
    const r = await linkWithCredential(before, cred);
    return { uid: r.user.uid, switched: false, name };
  } catch (e) {
    const c = code(e);
    if (c === 'auth/provider-already-linked') return { uid: before.uid, switched: false, name };
    if (c !== 'auth/credential-already-in-use' && c !== 'auth/email-already-in-use') throw e;
    // Apple tokens are single use: Firebase hands back a fresh credential in the error.
    const again = OAuthProvider.credentialFromError(e as never) ?? cred;
    await beforeSwitch();
    const r = await signInWithCredential(firebaseAuth(), again);
    return { uid: r.user.uid, switched: r.user.uid !== before.uid, name };
  }
}

/** `beforeSwitch` runs while still on the current account, right before moving to an older one. */
export async function signInWithApple(beforeSwitch: () => Promise<void>): Promise<SignInResult> {
  const Apple = await import('expo-apple-authentication');
  const rawNonce = Crypto.randomUUID() + Crypto.randomUUID();
  const hashed = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, rawNonce);
  let res;
  try {
    res = await Apple.signInAsync({
      requestedScopes: [Apple.AppleAuthenticationScope.FULL_NAME],
      nonce: hashed,
    });
  } catch (e) {
    if (code(e) === 'ERR_REQUEST_CANCELED') throw new Cancelled();
    throw e;
  }
  if (!res.identityToken) throw new Error('Apple не вернул токен входа');
  const cred = new OAuthProvider('apple.com').credential({ idToken: res.identityToken, rawNonce });
  const name = res.fullName?.givenName ?? null;
  return linkOrSwitch(cred, name, beforeSwitch);
}

export class Cancelled extends Error {
  constructor() {
    super('Отменено');
  }
}

function base64url(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function hexToBytes(hex: string): Uint8Array {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}

export async function signInWithVk(beforeSwitch: () => Promise<void>): Promise<SignInResult> {
  if (!VK_CLIENT_ID) throw new Error('Вход через ВК ещё не настроен');
  const verifier = base64url(Crypto.getRandomBytes(48));
  const challenge = base64url(hexToBytes(await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, verifier)));
  const state = base64url(Crypto.getRandomBytes(16));
  const url =
    'https://id.vk.com/authorize?' +
    new URLSearchParams({
      response_type: 'code',
      client_id: VK_CLIENT_ID,
      redirect_uri: VK_REDIRECT,
      state,
      code_challenge: challenge,
      code_challenge_method: 's256',
      scope: 'vkid.personal_info',
    }).toString();
  // Native: vk.html forwards to grimmap://vk; web: the popup lands on vk.html itself.
  const back = Platform.OS === 'web' ? VK_REDIRECT : 'grimmap://vk';
  const res = await WebBrowser.openAuthSessionAsync(url, back);
  if (res.type !== 'success') throw new Cancelled();
  const q = new URLSearchParams(res.url.split('?')[1] ?? '');
  // VK ID may wrap the answer as JSON in `payload`.
  let p: Record<string, string> = Object.fromEntries(q.entries());
  if (p.payload) {
    try {
      p = { ...p, ...JSON.parse(p.payload) };
    } catch {
      // keep the plain parameters
    }
  }
  if (p.error) throw new Error(`ВК: ${p.error_description || p.error}`);
  if (p.state !== state || !p.code) throw new Error('ВК вернул неверный ответ, попробуйте ещё раз');

  const before = current();
  const resp = await fetch(VK_AUTH_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      code: p.code,
      deviceId: p.device_id,
      verifier,
      redirectUri: VK_REDIRECT,
      state,
      idToken: await before.getIdToken(),
    }),
  });
  const data = (await resp.json().catch(() => ({}))) as { token?: string; name?: string; error?: string; existing?: boolean };
  if (!resp.ok || !data.token) throw new Error(data.error || `Сервер входа ответил ${resp.status}`);
  if (data.existing) await beforeSwitch();
  const r = await signInWithCustomToken(firebaseAuth(), data.token);
  return { uid: r.user.uid, switched: r.user.uid !== before.uid, name: data.name ?? null };
}

/** How the current account is signed in, for the settings card. */
export function accountProviders(u: User | null): ('apple' | 'vk')[] {
  if (!u) return [];
  const out: ('apple' | 'vk')[] = [];
  if (u.providerData.some((p) => p.providerId === 'apple.com')) out.push('apple');
  return out;
}

WebBrowser.maybeCompleteAuthSession();
