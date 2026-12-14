/**
 * Friends: people you add once (by their friend code or QR) and then invite into your
 * squad with a tap, without passing squad codes around. Pure helpers, tested in
 * test/friends.test.ts; Firestore paths and rules: src/services/friends.ts, firestore.rules
 * (`users/{uid}` with `friends`, `requests`, `invites`; `friendCodes/{code}`).
 *
 * Friendship is two-sided: A adds B (A's own `friends/B` + a request in B's `requests/A`);
 * B accepts (B's `friends/A`). Only then may A drop squad invites into B's `invites`.
 */

/** Friend codes: 8 characters without look-alikes (0/O, 1/I/L), so they read out loud. */
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const FRIEND_CODE_LENGTH = 8;

export function newFriendCode(random: () => number = Math.random): string {
  let s = '';
  for (let i = 0; i < FRIEND_CODE_LENGTH; i++) s += ALPHABET[Math.floor(random() * ALPHABET.length)];
  return s;
}

/** What someone typed or scanned → a friend code, or null. Accepts «abcd-efgh», spaces, a link. */
export function parseFriendCode(text: string): string | null {
  const link = /[?&]friend=([^&\s]+)/i.exec(text);
  const raw = (link ? decodeURIComponent(link[1]) : text).toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (raw.length !== FRIEND_CODE_LENGTH) return null;
  for (const ch of raw) if (!ALPHABET.includes(ch)) return null;
  return raw;
}

/** «ABCD-EFGH»: easier to read out and type. */
export function formatFriendCode(code: string): string {
  return code.length === FRIEND_CODE_LENGTH ? `${code.slice(0, 4)}-${code.slice(4)}` : code;
}

export type Friend = {
  uid: string;
  callsign: string;
  tag: string;
  /** They accepted (their `friends/<me>` exists): squad invites can reach them. */
  ok: boolean;
  at: number;
};

export type FriendRequest = { uid: string; callsign: string; tag: string; at: number };

export type SquadInvite = {
  teamId: string;
  code: string;
  name: string;
  from: string;
  fromName: string;
  at: number;
};

/** Accepted friends first, then by name. */
export function sortFriends(list: Friend[]): Friend[] {
  return [...list].sort((a, b) => Number(b.ok) - Number(a.ok) || a.callsign.localeCompare(b.callsign, 'ru'));
}

/** Invites worth showing: not for the squad I'm already in, newest per squad, at most a week old. */
export const INVITE_TTL_MS = 7 * 24 * 3600_000;

export function liveInvites(list: SquadInvite[], myTeamId: string | null, now: number): SquadInvite[] {
  const byTeam = new Map<string, SquadInvite>();
  for (const i of list) {
    if (i.teamId === myTeamId || now - i.at > INVITE_TTL_MS) continue;
    const cur = byTeam.get(i.teamId);
    if (!cur || cur.at < i.at) byTeam.set(i.teamId, i);
  }
  return [...byTeam.values()].sort((a, b) => b.at - a.at);
}

/** Friends that can get a squad invite now: accepted and not already in the squad. */
export function invitable(friends: Friend[], memberUids: Set<string>): Friend[] {
  return sortFriends(friends.filter((f) => f.ok && !memberUids.has(f.uid)));
}
