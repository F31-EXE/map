import { useEffect, useState } from 'react';

import { forgetTeam, parsePastTeams, rememberTeam, type PastTeam } from '../lib/pastTeams';
import { KEYS, loadJson, saveJson } from '../lib/storage';

/** «Мои прошлые отряды»: kept on this phone, filled by the session whenever a squad loads. */
let list: PastTeam[] = [];
const listeners = new Set<(l: PastTeam[]) => void>();
const ready = loadJson<unknown>(KEYS.pastTeams, []).then((v) => {
  // Anything remembered before the load finished stays (it's newer).
  for (const t of parsePastTeams(v)) list = rememberTeam(list, t);
  emit();
});

function emit() {
  for (const l of listeners) l(list);
}

function set(next: PastTeam[]) {
  list = next;
  emit();
  saveJson(KEYS.pastTeams, list).catch(() => {});
}

export function rememberPastTeam(t: { id: string; code: string; name: string }) {
  const cur = list.find((x) => x.id === t.id);
  // Same squad, same name: refresh the time at most once an hour, not on every snapshot.
  if (cur && cur.name === t.name && cur.code === t.code && Date.now() - cur.seen < 3600_000) return;
  ready.then(() => set(rememberTeam(list, { ...t, seen: Date.now() })));
}

export function forgetPastTeam(id: string) {
  set(forgetTeam(list, id));
}

export function usePastTeams(): PastTeam[] {
  const [l, setL] = useState(list);
  useEffect(() => {
    listeners.add(setL);
    setL(list);
    return () => {
      listeners.delete(setL);
    };
  }, []);
  return l;
}
