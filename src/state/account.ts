import { useEffect, useState } from 'react';

import { KEYS, loadJson, saveJson } from '../lib/storage';

/** How this phone's account is signed in (Apple / VK), or null for anonymous. */
export type Login = { provider: 'apple' | 'vk'; name: string | null; at: number };

let login: Login | null = null;
const listeners = new Set<(l: Login | null) => void>();
loadJson<Login | null>(KEYS.account, null).then((v) => {
  if (v && (v.provider === 'apple' || v.provider === 'vk')) {
    login = v;
    listeners.forEach((l) => l(login));
  }
});

export function setLogin(v: Login | null) {
  login = v;
  listeners.forEach((l) => l(login));
  saveJson(KEYS.account, v).catch(() => {});
}

export function getLogin(): Login | null {
  return login;
}

export function useLogin(): Login | null {
  const [v, setV] = useState(login);
  useEffect(() => {
    listeners.add(setV);
    setV(login);
    return () => {
      listeners.delete(setV);
    };
  }, []);
  return v;
}
