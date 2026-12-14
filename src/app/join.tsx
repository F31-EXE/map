import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';

import { parseInvite, type Invite } from '../lib/invite';
import { useSession } from '../state/session';
import { useGame } from '../state/game';
import { useFriends } from '../state/friends';
import { Button, Card, Eyebrow, Icon } from '../ui/components';
import { C, F } from '../ui/theme';

/**
 * Opened by grimmap://join?team=CODE or ?side=CODE — e.g. when the phone's own camera
 * reads a GrimMap QR. Asks before acting so a stray link can't move anyone silently.
 */
export default function JoinScreen() {
  const params = useLocalSearchParams<Record<string, string>>();
  const session = useSession();
  const { acceptInvite: acceptGameInvite } = useGame();
  const friends = useFriends();
  const acceptInvite = async (i: Invite): Promise<string> =>
    i.kind === 'friend' ? `${await friends.add(i.code)} — заявка в друзья отправлена` : acceptGameInvite(i);
  const [busy, setBusy] = useState(false);

  // Every invite kind the scanner knows (game tech, side to game, claim…), not only squads:
  // the same link opened from a messenger used to say «не распознана».
  const query = Object.entries(params)
    .filter(([, v]) => typeof v === 'string')
    .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
    .join('&');
  const invite: Invite | null = parseInvite(`grimmap://join?${query}`);

  const accept = async () => {
    if (!invite) return;
    setBusy(true);
    try {
      const message = await acceptInvite(invite);
      router.replace(invite.kind === 'hq' || invite.kind === 'claim' ? '/side' : invite.kind === 'game' ? '/game' : invite.kind === 'friend' ? '/friends' : '/team');
      Alert.alert('Готово', message);
    } catch (e) {
      Alert.alert('Не получилось', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (!invite) {
    return (
      <View style={styles.root}>
        <Card>
          <Text style={styles.text}>Ссылка-приглашение не распознана.</Text>
        </Card>
      </View>
    );
  }

  const COPY: Record<Invite['kind'], [string, string, string]> = {
    team: [
      'Приглашение в отряд',
      session.teamId ? 'Вы уже в отряде. При вступлении вы перейдёте в новый.' : 'Вы появитесь на карте у бойцов этого отряда.',
      'Вступить',
    ],
    side: ['Присоединить отряд к стороне', 'Командир стороны увидит ваш отряд на своей карте и сможет отдавать приказы его командирам.', 'Присоединить отряд'],
    hq: ['Приглашение в штаб стороны', 'Вы войдёте в штаб стороны. Роль — заместитель или командир направления — даст командир стороны.', 'Войти в штаб'],
    dir: ['Отряд в направление', 'Ваш отряд войдёт в сторону и в направление: командир направления будет видеть его и отдавать приказы.', 'Присоединить отряд'],
    game: ['Игротех большой игры', 'Вы станете игротехом: стороны, режимы, матч и все бойцы на карте.', 'Стать игротехом'],
    gameside: ['Сторона в большую игру', 'Ваша сторона войдёт в игру, её бойцы начнут получать очки.', 'Подключить сторону'],
    friend: ['Добавить в друзья', 'Боец получит заявку. Когда он её примет, вы сможете звать друг друга в отряд одним нажатием.', 'Добавить в друзья'],
    claim: ['Командир стороны', 'Сторона, созданная игротехом, станет вашей: штаб, заместители, приказы отрядам.', 'Принять сторону'],
  };
  const [title, text, action] = COPY[invite.kind];
  const isTeam = invite.kind === 'team';
  return (
    <View style={styles.root}>
      <Card style={{ gap: 16, alignItems: 'center' }}>
        <Icon name={isTeam ? 'account-group' : 'flag-variant'} size={44} color={C.accent} />
        <Eyebrow>{title}</Eyebrow>
        <Text style={styles.code}>{invite.code}</Text>
        <Text style={styles.text}>{text}</Text>
        <Button
          title={action}
          icon="check"
          busy={busy}
          onPress={accept}
          style={{ alignSelf: 'stretch' }}
        />
        <Button title="Отмена" kind="ghost" onPress={() => router.replace('/')} style={{ alignSelf: 'stretch' }} />
      </Card>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, padding: 16, justifyContent: 'center', width: '100%', maxWidth: 520, alignSelf: 'center' },
  code: { color: C.accent, fontSize: 34, fontFamily: F.mono, letterSpacing: 6 },
  text: { color: C.dim, fontSize: 15, lineHeight: 21, fontFamily: F.regular, textAlign: 'center' },
});
