import { useEffect, useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';

import { appleAvailable, Cancelled, vkAvailable } from '../services/account';
import { useLogin } from '../state/account';
import { useFriends } from '../state/friends';
import { useSession } from '../state/session';
import { Button, Card, Eyebrow, Icon } from './components';
import { C, F } from './theme';

/**
 * «Аккаунт»: sign in with Apple or VK so the account survives reinstalling the app or
 * moving to a new phone (squads, creator rights, friends). Without it the account is
 * anonymous and lives only inside this installation.
 */
export function AccountCard() {
  const s = useSession();
  const login = useLogin();
  const fr = useFriends();
  const [apple, setApple] = useState(false);
  const [busy, setBusy] = useState<'apple' | 'vk' | null>(null);

  useEffect(() => {
    appleAvailable().then(setApple);
  }, []);

  if (!s.firebaseEnabled) return null;
  const vk = vkAvailable;
  if (!apple && !vk && !login) return null;

  const go = async (p: 'apple' | 'vk') => {
    setBusy(p);
    try {
      const r = await fr.signIn(p);
      Alert.alert(
        'Готово',
        r.switched
          ? 'Вы вошли в свой прежний аккаунт: отряд, права и друзья вернулись.'
          : 'Аккаунт привязан. Если переустановите приложение или смените телефон — войдите так же, и всё вернётся.'
      );
    } catch (e) {
      if (!(e instanceof Cancelled)) Alert.alert('Не получилось войти', (e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  return (
    <Card style={{ gap: 12 }}>
      <Eyebrow>Аккаунт</Eyebrow>
      {login ? (
        <View style={styles.row}>
          <Icon name={login.provider === 'apple' ? 'apple' : 'alpha-v-box'} size={26} color={C.accent} />
          <View style={{ flex: 1 }}>
            <Text style={styles.title}>
              Вход через {login.provider === 'apple' ? 'Apple' : 'ВКонтакте'}
              {login.name ? ` · ${login.name}` : ''}
            </Text>
            <Text style={styles.sub}>Отряды, права и друзья сохранятся при переустановке и на новом телефоне.</Text>
          </View>
        </View>
      ) : (
        <>
          <Text style={styles.sub}>
            Сейчас аккаунт живёт только в этом приложении: если его удалить, вы появитесь в отряде заново, а права
            создателя останутся у старой копии. Войдите — и всё вернётся после переустановки.
          </Text>
          {apple && (
            <Button title="Войти через Apple" icon="apple" busy={busy === 'apple'} disabled={!!busy} onPress={() => go('apple')} />
          )}
          {vk && (
            <Button
              title="Войти через ВКонтакте"
              icon="alpha-v-box"
              kind={apple ? 'secondary' : 'primary'}
              busy={busy === 'vk'}
              disabled={!!busy}
              onPress={() => go('vk')}
            />
          )}
        </>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  title: { color: C.text, fontSize: 16, fontFamily: F.semibold },
  sub: { color: C.dim, fontSize: 13, lineHeight: 18, fontFamily: F.regular },
});
