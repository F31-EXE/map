import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  formatFriendCode,
  invitable,
  INVITE_TTL_MS,
  liveInvites,
  newFriendCode,
  parseFriendCode,
  sortFriends,
  type Friend,
  type SquadInvite,
} from '../src/lib/friends';

test('friend codes round-trip through typing, dashes and links', () => {
  for (let i = 0; i < 50; i++) {
    const code = newFriendCode();
    assert.equal(code.length, 8);
    assert.equal(parseFriendCode(code), code);
    assert.equal(parseFriendCode(formatFriendCode(code).toLowerCase()), code);
    assert.equal(parseFriendCode(`grimmap://join?friend=${code}`), code);
  }
  assert.equal(parseFriendCode('ABCD'), null);
  assert.equal(parseFriendCode('ABCDEFG0'), null, 'zero is not in the alphabet');
  assert.equal(parseFriendCode('ABCD EFGH'), 'ABCDEFGH');
});

const f = (uid: string, callsign: string, ok: boolean): Friend => ({ uid, callsign, tag: '', ok, at: 0 });

test('accepted friends first, then by name; only accepted non-members are invitable', () => {
  const list = [f('1', 'Яр', true), f('2', 'Гром', false), f('3', 'Альфа', true), f('4', 'Бор', true)];
  assert.deepEqual(sortFriends(list).map((x) => x.callsign), ['Альфа', 'Бор', 'Яр', 'Гром']);
  assert.deepEqual(invitable(list, new Set(['4'])).map((x) => x.uid), ['3', '1']);
});

test('invites: newest per squad, not my own squad, not stale', () => {
  const now = 10 * INVITE_TTL_MS;
  const inv = (teamId: string, at: number, from = 'a'): SquadInvite => ({ teamId, code: 'X', name: teamId, from, fromName: from, at });
  const out = liveInvites(
    [inv('t1', now - 1000, 'a'), inv('t1', now - 10, 'b'), inv('mine', now), inv('old', now - INVITE_TTL_MS - 1)],
    'mine',
    now
  );
  assert.deepEqual(out.map((i) => [i.teamId, i.from]), [['t1', 'b']]);
});
