import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { liveInvites, sortFriends, type Friend, type FriendRequest, type SquadInvite } from '../lib/friends';
import { KEYS, loadJson, saveJson } from '../lib/storage';
import * as svc from '../services/friends';
import { useSession } from './session';

type Friends = {
  /** My friend code, null until the card exists (made on «Друзья» or when adding someone). */
  code: string | null;
  ensureCode: () => Promise<string>;
  friends: Friend[];
  requests: FriendRequest[];
  /** Squad invites from friends, newest per squad, not for my current squad. */
  invites: SquadInvite[];
  add: (code: string) => Promise<string>;
  accept: (r: FriendRequest) => Promise<void>;
  decline: (uid: string) => Promise<void>;
  remove: (uid: string) => Promise<void>;
  /** Checks whether friends I added have accepted since. */
  refresh: () => void;
  invite: (uids: string[]) => Promise<void>;
  joinInvite: (i: SquadInvite) => Promise<void>;
  dropInvite: (teamId: string) => Promise<void>;
};

const Ctx = createContext<Friends | null>(null);

export function FriendsProvider({ children }: { children: ReactNode }) {
  const session = useSession();
  const { uid, callsign, tag, team, joinTeam } = session;
  const [code, setCode] = useState<string | null>(null);
  const [friends, setFriends] = useState<Friend[]>([]);
  const [requests, setRequests] = useState<FriendRequest[]>([]);
  const [rawInvites, setRawInvites] = useState<SquadInvite[]>([]);
  const me = useMemo(() => ({ callsign: callsign || 'Боец', tag }), [callsign, tag]);

  useEffect(() => {
    loadJson<string | null>(KEYS.friendCode, null).then((c) => c && setCode(c));
  }, []);

  // Requests and invites are listened to from the start (they can arrive any time);
  // friends too — a short list, read once per change.
  useEffect(() => {
    if (!uid || !session.firebaseEnabled) return;
    const quiet = () => {};
    const subs = [
      svc.subscribeFriends(uid, (l) => setFriends(sortFriends(l)), quiet),
      svc.subscribeRequests(uid, setRequests, quiet),
      svc.subscribeInvites(uid, setRawInvites, quiet),
    ];
    return () => subs.forEach((u) => u());
  }, [uid, session.firebaseEnabled]);

  // A changed callsign/tag goes onto my card (only once it exists).
  const sent = useRef('');
  useEffect(() => {
    if (!uid || !code) return;
    const key = `${me.callsign}|${me.tag}`;
    if (!sent.current) {
      sent.current = key;
      return;
    }
    if (sent.current === key) return;
    sent.current = key;
    svc.updateProfile(uid, me).catch(() => {});
  }, [uid, code, me]);

  const requireUid = useCallback(() => {
    if (!uid) throw new Error('Нет связи с сервером');
    return uid;
  }, [uid]);

  const ensureCode = useCallback(async () => {
    const c = await svc.ensureProfile(requireUid(), me, code);
    sent.current = `${me.callsign}|${me.tag}`;
    if (c !== code) {
      setCode(c);
      await saveJson(KEYS.friendCode, c);
    }
    return c;
  }, [requireUid, me, code]);

  const refresh = useCallback(() => {
    if (!uid) return;
    for (const f of friends) if (!f.ok) svc.checkAccepted(uid, f.uid).catch(() => {});
  }, [uid, friends]);

  const value = useMemo<Friends>(
    () => ({
      code,
      ensureCode,
      friends,
      requests,
      invites: liveInvites(rawInvites, team?.id ?? null, Date.now()),
      add: async (c) => {
        // They see my name on the request and must be able to find me back.
        await ensureCode();
        return svc.addFriend(requireUid(), me, c);
      },
      accept: async (r) => {
        await ensureCode();
        await svc.acceptRequest(requireUid(), r);
      },
      decline: (from) => svc.declineRequest(requireUid(), from),
      remove: (them) => svc.removeFriend(requireUid(), them),
      refresh,
      invite: async (uids) => {
        if (!team) throw new Error('Сначала вступите в отряд');
        await svc.inviteToSquad(requireUid(), me.callsign, { id: team.id, code: team.code, name: team.name }, uids);
      },
      joinInvite: async (i) => {
        await joinTeam(i.code);
        await svc.dropInvite(requireUid(), i.teamId).catch(() => {});
      },
      dropInvite: (teamId) => svc.dropInvite(requireUid(), teamId),
    }),
    [code, ensureCode, friends, requests, rawInvites, team, me, requireUid, refresh, joinTeam]
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useFriends(): Friends {
  const v = useContext(Ctx);
  if (!v) throw new Error('useFriends outside FriendsProvider');
  return v;
}
