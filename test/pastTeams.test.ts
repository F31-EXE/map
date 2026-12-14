import assert from 'node:assert/strict';
import { test } from 'node:test';

import { forgetTeam, MAX_PAST_TEAMS, parsePastTeams, pastTeamsText, rememberTeam } from '../src/lib/pastTeams.ts';

test('remembers squads newest first, once each, up to the limit', () => {
  let l = rememberTeam([], { id: 'a', code: 'AAAAAA', name: 'Альфа', seen: 1 });
  l = rememberTeam(l, { id: 'b', code: 'BBBBBB', name: 'Браво', seen: 2 });
  l = rememberTeam(l, { id: 'a', code: 'AAAAAA', name: 'Альфа-2', seen: 3 });
  assert.deepEqual(l.map((t) => t.name), ['Альфа-2', 'Браво']);
  for (let i = 0; i < 20; i++) l = rememberTeam(l, { id: 'x' + i, code: 'X' + i, name: 'X', seen: 10 + i });
  assert.equal(l.length, MAX_PAST_TEAMS);
  assert.equal(l[0].id, 'x19');
  assert.deepEqual(rememberTeam(l, { id: '', code: '', name: '', seen: 99 }), l);
  assert.equal(forgetTeam(l, 'x19')[0].id, 'x18');
});

test('stored values are checked; the text lists names and codes', () => {
  assert.deepEqual(parsePastTeams(null), []);
  assert.deepEqual(parsePastTeams([{ id: 'a', code: 'C', name: 'N' }, { id: 1 }]), [{ id: 'a', code: 'C', name: 'N', seen: 0 }]);
  assert.match(pastTeamsText([{ id: 'a', code: 'K7QX2M', name: 'Альфа', seen: 1 }]), /Альфа — K7QX2M/);
});
