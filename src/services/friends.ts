import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  serverTimestamp,
  updateDoc,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';

import { firestore } from '../lib/firebase';
import { newFriendCode, type Friend, type FriendRequest, type SquadInvite } from '../lib/friends';

/**
 * Friends in Firestore (rules: `users` and `friendCodes` in firestore.rules):
 *   users/{uid}                       public card: callsign, tag, code
 *   users/{uid}/friends/{friendUid}   my friends (I write); they may read theirs about me
 *   users/{uid}/requests/{fromUid}    friend requests to me
 *   users/{uid}/invites/{teamId}      squad invites to me, from accepted friends only
 *   friendCodes/{code}                → { uid }
 */

const ms = (v: unknown): number => {
  const t = v as { toMillis?: () => number } | number | undefined;
  return typeof t === 'number' ? t : t?.toMillis?.() ?? Date.now();
};

export type Profile = { callsign: string; tag: string };

/** Makes sure I have a public card and a friend code; returns the code. */
export async function ensureProfile(uid: string, me: Profile, known: string | null): Promise<string> {
  const db = firestore();
  const ref = doc(db, 'users', uid);
  const snap = await getDoc(ref);
  const have = snap.exists() ? (snap.data().code as string | undefined) : undefined;
  if (have) {
    if (snap.data()!.callsign !== me.callsign || (snap.data()!.tag ?? '') !== me.tag) {
      await updateDoc(ref, { callsign: me.callsign, tag: me.tag || null, at: serverTimestamp() });
    }
    return have;
  }
  for (let attempt = 0; attempt < 6; attempt++) {
    const code = attempt === 0 && known ? known : newFriendCode();
    const codeRef = doc(db, 'friendCodes', code);
    const taken = await getDoc(codeRef).catch(() => null);
    if (taken?.exists() && taken.data().uid !== uid) continue;
    const batch = writeBatch(db);
    batch.set(ref, { callsign: me.callsign, tag: me.tag || null, code, at: serverTimestamp() });
    if (!taken?.exists()) batch.set(codeRef, { uid });
    await batch.commit();
    return code;
  }
  throw new Error('Не удалось выдать код друга, попробуйте ещё раз');
}

/** The squad my signed-in account is in, so signing in after a reinstall brings it back. */
export async function setCardTeam(uid: string, teamId: string | null): Promise<void> {
  await updateDoc(doc(firestore(), 'users', uid), { teamId });
}

export async function getCardTeam(uid: string): Promise<string | null> {
  const snap = await getDoc(doc(firestore(), 'users', uid)).catch(() => null);
  const t = snap?.exists() ? snap.data().teamId : null;
  return typeof t === 'string' ? t : null;
}

/** Keeps my card's callsign/tag current (only when it already exists). */
export async function updateProfile(uid: string, me: Profile): Promise<void> {
  await updateDoc(doc(firestore(), 'users', uid), { callsign: me.callsign, tag: me.tag || null, at: serverTimestamp() });
}

/** Adds someone by their friend code: my `friends/<them>` + a request in their `requests/<me>`. */
export async function addFriend(uid: string, me: Profile, code: string): Promise<string> {
  const db = firestore();
  const snap = await getDoc(doc(db, 'friendCodes', code));
  if (!snap.exists()) throw new Error(`Код ${code} не найден`);
  const them = snap.data().uid as string;
  if (them === uid) throw new Error('Это ваш собственный код');
  const card = await getDoc(doc(db, 'users', them));
  const callsign = (card.exists() && (card.data().callsign as string)) || 'Боец';
  const tag = (card.exists() && (card.data().tag as string)) || '';
  // Already friends from their side (they added me first): no request needed.
  const theirs = await getDoc(doc(db, 'users', them, 'friends', uid)).catch(() => null);
  const ok = !!theirs?.exists();
  const batch = writeBatch(db);
  batch.set(doc(db, 'users', uid, 'friends', them), { callsign, tag: tag || null, ok, at: serverTimestamp() });
  if (!ok) batch.set(doc(db, 'users', them, 'requests', uid), { callsign: me.callsign, tag: me.tag || null, at: serverTimestamp() });
  // Their request to me, if any, is answered by this.
  else batch.delete(doc(db, 'users', uid, 'requests', them));
  await batch.commit();
  return callsign;
}

/** Accepting a request: my own `friends/<them>`, request gone. */
export async function acceptRequest(uid: string, r: FriendRequest): Promise<void> {
  const db = firestore();
  const batch = writeBatch(db);
  batch.set(doc(db, 'users', uid, 'friends', r.uid), { callsign: r.callsign, tag: r.tag || null, ok: true, at: serverTimestamp() });
  batch.delete(doc(db, 'users', uid, 'requests', r.uid));
  await batch.commit();
}

export async function declineRequest(uid: string, from: string): Promise<void> {
  await deleteDoc(doc(firestore(), 'users', uid, 'requests', from));
}

/** Unfriending is mutual: both sides' entries and a pending request go. */
export async function removeFriend(uid: string, them: string): Promise<void> {
  const db = firestore();
  await Promise.allSettled([
    deleteDoc(doc(db, 'users', uid, 'friends', them)),
    deleteDoc(doc(db, 'users', them, 'friends', uid)),
    deleteDoc(doc(db, 'users', them, 'requests', uid)),
  ]);
}

/** Did they accept? (Their `friends/<me>` is readable by me.) Marks my entry when they did. */
export async function checkAccepted(uid: string, them: string): Promise<boolean> {
  const db = firestore();
  const snap = await getDoc(doc(db, 'users', them, 'friends', uid)).catch(() => null);
  if (!snap?.exists()) return false;
  await updateDoc(doc(db, 'users', uid, 'friends', them), { ok: true }).catch(() => {});
  return true;
}

export function subscribeFriends(uid: string, cb: (l: Friend[]) => void, onError: (e: Error) => void): Unsubscribe {
  return onSnapshot(
    collection(firestore(), 'users', uid, 'friends'),
    (s) =>
      cb(
        s.docs.map((d) => ({
          uid: d.id,
          callsign: (d.data().callsign as string) || 'Боец',
          tag: (d.data().tag as string) || '',
          ok: d.data().ok === true,
          at: ms(d.data().at),
        }))
      ),
    onError
  );
}

export function subscribeRequests(uid: string, cb: (l: FriendRequest[]) => void, onError: (e: Error) => void): Unsubscribe {
  return onSnapshot(
    collection(firestore(), 'users', uid, 'requests'),
    (s) =>
      cb(
        s.docs.map((d) => ({
          uid: d.id,
          callsign: (d.data().callsign as string) || 'Боец',
          tag: (d.data().tag as string) || '',
          at: ms(d.data().at),
        }))
      ),
    onError
  );
}

export function subscribeInvites(uid: string, cb: (l: SquadInvite[]) => void, onError: (e: Error) => void): Unsubscribe {
  return onSnapshot(
    collection(firestore(), 'users', uid, 'invites'),
    (s) =>
      cb(
        s.docs.map((d) => ({
          teamId: d.id,
          code: d.data().code as string,
          name: (d.data().name as string) || 'Отряд',
          from: d.data().from as string,
          fromName: (d.data().fromName as string) || 'Друг',
          at: ms(d.data().at),
        }))
      ),
    onError
  );
}

/** Squad invites to chosen friends, one doc per friend (keyed by squad: a newer one replaces). */
export async function inviteToSquad(
  uid: string,
  fromName: string,
  team: { id: string; code: string; name: string },
  friendUids: string[]
): Promise<void> {
  const db = firestore();
  const batch = writeBatch(db);
  for (const f of friendUids) {
    batch.set(doc(db, 'users', f, 'invites', team.id), {
      teamId: team.id,
      code: team.code,
      name: team.name,
      from: uid,
      fromName,
      at: serverTimestamp(),
    });
  }
  await batch.commit();
}

export async function dropInvite(uid: string, teamId: string): Promise<void> {
  await deleteDoc(doc(firestore(), 'users', uid, 'invites', teamId));
}

/** «Удалить мои данные»: card, code, my friends (and me from theirs), requests, invites. */
export async function deleteMyFriends(uid: string): Promise<void> {
  const db = firestore();
  const card = await getDoc(doc(db, 'users', uid)).catch(() => null);
  const code = card?.exists() ? (card.data().code as string | undefined) : undefined;
  const subs = await Promise.all(
    ['friends', 'requests', 'invites'].map((c) => getDocs(collection(db, 'users', uid, c)).catch(() => null))
  );
  const jobs: Promise<unknown>[] = [];
  subs[0]?.docs.forEach((d) => jobs.push(removeFriend(uid, d.id)));
  subs[1]?.docs.forEach((d) => jobs.push(deleteDoc(d.ref)));
  subs[2]?.docs.forEach((d) => jobs.push(deleteDoc(d.ref)));
  await Promise.allSettled(jobs);
  if (code) await deleteDoc(doc(db, 'friendCodes', code)).catch(() => {});
  await deleteDoc(doc(db, 'users', uid)).catch(() => {});
}
