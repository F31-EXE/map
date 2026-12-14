import * as Clipboard from 'expo-clipboard';
import { router } from 'expo-router';
import { useHeaderHeight } from 'expo-router/react-navigation';
import { useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, Share, StyleSheet, Text, TextInput, View } from 'react-native';

import { formatFriendCode, invitable, parseFriendCode, type Friend } from '../lib/friends';
import { inviteUrl } from '../lib/invite';
import { withTag } from '../lib/tag';
import { useFriends } from '../state/friends';
import { useSession } from '../state/session';
import { confirmDestructive } from '../ui/confirm';
import { QrCode } from '../ui/QrCode';
import { Button, Card, Eyebrow, Icon, KeyboardScroll } from '../ui/components';
import { C, F, R } from '../ui/theme';

/**
 * «Друзья»: my friend code / QR, adding by code, requests to accept, the friend list,
 * and — while in a squad — inviting chosen friends into it with one tap.
 */
export default function FriendsScreen() {
  const s = useSession();
  const fr = useFriends();
  const headerHeight = useHeaderHeight();
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [showQr, setShowQr] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(new Set());

  // Make my card/code on first open.
  useEffect(() => {
    if (s.uid) fr.ensureCode().catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s.uid]);
  // See whether people I added have accepted since (once the list has loaded, and while open).
  const pending = fr.friends.filter((f) => !f.ok).map((f) => f.uid).join(',');
  useEffect(() => {
    if (!pending) return;
    fr.refresh();
    const t = setInterval(fr.refresh, 30_000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pending]);

  const run = async (key: string, fn: () => Promise<unknown>, done?: string) => {
    setBusy(key);
    try {
      await fn();
      if (done) Alert.alert('Готово', done);
    } catch (e) {
      Alert.alert('Не получилось', (e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const members = useMemo(() => new Set(s.members.map((m) => m.id)), [s.members]);
  const canInvite = s.team ? invitable(fr.friends, members) : [];

  if (!s.firebaseEnabled) {
    return (
      <View style={styles.root}>
        <Card>
          <Text style={styles.text}>Друзья работают только с сервером: в одиночном режиме их нет.</Text>
        </Card>
      </View>
    );
  }

  const code = fr.code;
  const add = () => {
    const c = parseFriendCode(typed);
    if (!c) {
      Alert.alert('Неверный код', 'Код друга — 8 букв и цифр, например ABCD-EF23.');
      return;
    }
    run('add', async () => {
      const name = await fr.add(c);
      setTyped('');
      Alert.alert('Заявка отправлена', `${name} увидит её во вкладке «Отряд» → «Друзья».`);
    });
  };

  const toggle = (uid: string) =>
    setPicked((p) => {
      const n = new Set(p);
      if (n.has(uid)) n.delete(uid);
      else n.add(uid);
      return n;
    });

  return (
    <KeyboardScroll headerOffset={headerHeight} contentContainerStyle={styles.scroll}>
      {/* My code */}
      <Card style={{ gap: 10 }}>
        <Eyebrow>Мой код друга</Eyebrow>
        <Text style={styles.code} selectable>
          {code ? formatFriendCode(code) : '…'}
        </Text>
        <Text style={styles.sub}>Продиктуйте код или покажите QR. Друг добавит вас, вы примете заявку — и сможете звать друг друга в отряд.</Text>
        <View style={styles.row}>
          <Button
            title={showQr ? 'Скрыть QR' : 'Показать QR'}
            icon="qrcode"
            kind="secondary"
            style={{ flex: 1 }}
            onPress={() => setShowQr((v) => !v)}
          />
          <Button
            title="Отправить"
            icon="share-variant"
            kind="secondary"
            style={{ flex: 1 }}
            onPress={() =>
              code &&
              Share.share({
                message: `Добавь меня в друзья в GrimMap: Отряд → Друзья → код ${formatFriendCode(code)}\n${inviteUrl({ kind: 'friend', code })}`,
              })
            }
          />
        </View>
        {showQr && code ? (
          <View style={{ alignItems: 'center', gap: 6 }}>
            <QrCode value={inviteUrl({ kind: 'friend', code })} size={220} />
            <Text style={styles.sub}>Друг сканирует в GrimMap: Отряд → «Сканировать QR»</Text>
          </View>
        ) : null}
        {code ? (
          <Pressable onPress={() => Clipboard.setStringAsync(code)} hitSlop={6}>
            <Text style={styles.link}>Скопировать код</Text>
          </Pressable>
        ) : null}
      </Card>

      {/* Add */}
      <Card style={{ gap: 10 }}>
        <Eyebrow>Добавить друга</Eyebrow>
        <TextInput
          value={typed}
          onChangeText={setTyped}
          placeholder="ABCD-EF23"
          placeholderTextColor={C.faint}
          autoCapitalize="characters"
          autoCorrect={false}
          maxLength={40}
          style={styles.input}
          selectionColor={C.accent}
          onSubmitEditing={add}
        />
        <View style={styles.row}>
          <Button title="Добавить" icon="account-plus" busy={busy === 'add'} style={{ flex: 1 }} onPress={add} />
          <Button title="Сканировать" icon="qrcode-scan" kind="secondary" style={{ flex: 1 }} onPress={() => router.push('/scan')} />
        </View>
      </Card>

      {/* Requests */}
      {fr.requests.length > 0 && (
        <Card style={{ gap: 8 }}>
          <Eyebrow>Заявки в друзья</Eyebrow>
          {fr.requests.map((r) => (
            <View key={r.uid} style={styles.row}>
              <Icon name="account-question" size={22} color={C.warn} />
              <Text style={[styles.name, { flex: 1 }]} numberOfLines={2}>
                {withTag(r.callsign, r.tag)}
              </Text>
              <Button title="Принять" busy={busy === `acc${r.uid}`} onPress={() => run(`acc${r.uid}`, () => fr.accept(r))} />
              <Pressable hitSlop={8} accessibilityLabel="Отклонить" onPress={() => run(`dec${r.uid}`, () => fr.decline(r.uid))}>
                <Icon name="close" size={20} color={C.faint} />
              </Pressable>
            </View>
          ))}
        </Card>
      )}

      {/* Invite into my squad */}
      {s.team && (
        <Card style={{ gap: 8 }}>
          <Eyebrow>Позвать в «{s.team.name}»</Eyebrow>
          {canInvite.length === 0 ? (
            <Text style={styles.sub}>
              {fr.friends.some((f) => f.ok) ? 'Все друзья уже в отряде.' : 'Звать можно друзей, которые приняли вашу заявку.'}
            </Text>
          ) : (
            <>
              {canInvite.map((f) => (
                <Pressable key={f.uid} style={styles.row} onPress={() => toggle(f.uid)} accessibilityRole="checkbox" accessibilityState={{ checked: picked.has(f.uid) }}>
                  <Icon name={picked.has(f.uid) ? 'checkbox-marked' : 'checkbox-blank-outline'} size={24} color={picked.has(f.uid) ? C.accent : C.dim} />
                  <Text style={[styles.name, { flex: 1 }]} numberOfLines={2}>
                    {withTag(f.callsign, f.tag)}
                  </Text>
                </Pressable>
              ))}
              <View style={styles.row}>
                <Button
                  title={picked.size ? `Пригласить (${picked.size})` : 'Пригласить'}
                  icon="send"
                  disabled={!picked.size}
                  busy={busy === 'invite'}
                  style={{ flex: 1 }}
                  onPress={() =>
                    run('invite', async () => {
                      await fr.invite([...picked]);
                      setPicked(new Set());
                    }, 'Приглашения отправлены: друзья увидят их во вкладке «Отряд».')
                  }
                />
                <Button
                  title={picked.size === canInvite.length ? 'Никого' : 'Всех'}
                  kind="ghost"
                  onPress={() => setPicked(picked.size === canInvite.length ? new Set() : new Set(canInvite.map((f) => f.uid)))}
                />
              </View>
            </>
          )}
        </Card>
      )}

      {/* Friends */}
      <Card style={{ gap: 4 }}>
        <Eyebrow>Друзья{fr.friends.length ? ` · ${fr.friends.length}` : ''}</Eyebrow>
        {fr.friends.length === 0 ? (
          <Text style={styles.sub}>Пока никого. Добавьте друга по коду или QR.</Text>
        ) : (
          fr.friends.map((f) => <FriendRow key={f.uid} f={f} inSquad={members.has(f.uid)} onRemove={() => run(`rm${f.uid}`, () => fr.remove(f.uid))} />)
        )}
      </Card>
    </KeyboardScroll>
  );
}

function FriendRow({ f, inSquad, onRemove }: { f: Friend; inSquad: boolean; onRemove: () => void }) {
  return (
    <View style={[styles.row, { paddingVertical: 6 }]}>
      <Icon name={f.ok ? 'account-check' : 'account-clock'} size={22} color={f.ok ? C.accent : C.dim} />
      <View style={{ flex: 1 }}>
        <Text style={styles.name} numberOfLines={2}>
          {withTag(f.callsign, f.tag)}
        </Text>
        <Text style={styles.sub}>{inSquad ? 'в вашем отряде' : f.ok ? 'друг' : 'ждёт подтверждения'}</Text>
      </View>
      <Pressable
        hitSlop={8}
        accessibilityLabel={`Удалить ${f.callsign} из друзей`}
        onPress={() => confirmDestructive(`Удалить ${f.callsign} из друзей?`, 'Вы пропадёте и из его списка.', 'Удалить', onRemove)}
      >
        <Icon name="account-remove-outline" size={20} color={C.faint} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, padding: 16 },
  scroll: { padding: 16, gap: 12, width: '100%', maxWidth: 620, alignSelf: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  code: { color: C.accent, fontSize: 30, fontFamily: F.mono, letterSpacing: 4, textAlign: 'center' },
  text: { color: C.dim, fontSize: 15, lineHeight: 21, fontFamily: F.regular },
  sub: { color: C.dim, fontSize: 13, lineHeight: 18, fontFamily: F.regular },
  name: { color: C.text, fontSize: 16, fontFamily: F.semibold },
  link: { color: C.accent, fontSize: 14, fontFamily: F.semibold, textAlign: 'center' },
  input: {
    backgroundColor: C.elevated,
    color: C.text,
    borderRadius: R.md,
    paddingHorizontal: 14,
    height: 52,
    borderWidth: 1,
    borderColor: C.line,
    fontSize: 18,
    fontFamily: F.mono,
    letterSpacing: 2,
  },
});
