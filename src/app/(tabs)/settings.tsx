import Constants from 'expo-constants';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Linking, Pressable, Share, StyleSheet, Switch, Text, TextInput, View } from 'react-native';

import { cropAvatar, pickPhoto, type PickedPhoto } from '../../services/avatar';
import { BACKGROUND_SUPPORTED } from '../../services/backgroundLocation';
import { clearLastError, lastError } from '../../services/crashGuard';
import { TRAIL_CHOICES } from '../../lib/trail';
import { setNight, useNight } from '../../state/night';
import { setLte, useLte } from '../../state/network';
import { say, setVoice, setVolume, useVoice, useVolume } from '../../state/voice';
import { setTrailMinutes, useTrailMinutes } from '../../state/trail';
import { useSession } from '../../state/session';
import { ROLES } from '../../lib/roles';
import { cleanTag, TAG_MAX, withTag } from '../../lib/tag';
import { Avatar, Button, Card, Eyebrow, Icon, KeyboardScroll, RoleIcon, tap, type IconName } from '../../ui/components';
import { confirmDestructive } from '../../ui/confirm';
import { AvatarCropper } from '../../ui/AvatarCropper';
import { RadioCard } from '../../ui/RadioCard';
import { RolePicker } from '../../ui/RolePicker';
import { UpdatesCard } from '../../ui/UpdatesCard';
import { AccountCard } from '../../ui/AccountCard';
import { ConnectionCheck } from '../../ui/ConnectionCheck';
import { C, F, R } from '../../ui/theme';

const VOLUMES = [0.25, 0.5, 0.75, 1];

const PRIVACY_URL = 'https://f31-exe.github.io/map/privacy.html';

export default function SettingsScreen() {
  const s = useSession();
  const lte = useLte();
  const night = useNight();
  const voice = useVoice();
  const volume = useVolume();
  const trailMinutes = useTrailMinutes();
  const [crash, setCrash] = useState<string | null>(null);
  useEffect(() => {
    lastError().then(setCrash);
  }, []);
  const [callsign, setCallsign] = useState(s.callsign);
  const [tag, setTag] = useState(s.tag);
  useEffect(() => setTag(s.tag), [s.tag]);
  const tagDirty = cleanTag(tag) !== s.tag;
  const [busy, setBusy] = useState(false);
  const [cropping, setCropping] = useState<PickedPhoto | null>(null);
  const [rolesOpen, setRolesOpen] = useState(false);
  useEffect(() => setCallsign(s.callsign), [s.callsign]);
  const callsignDirty = callsign.trim() !== s.callsign;
  const color = s.teamId ? s.teamColor : C.accent;

  const run = async (fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      Alert.alert('Ошибка', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const changeAvatar = () => {
    const pick = () =>
      run(async () => {
        const photo = await pickPhoto();
        if (photo) setCropping(photo);
      });
    if (!s.avatar) return pick();
    Alert.alert('Аватар', undefined, [
      { text: 'Выбрать другое фото', onPress: pick },
      { text: 'Удалить фото', style: 'destructive', onPress: () => run(() => s.setAvatar(null)) },
      { text: 'Отмена', style: 'cancel' },
    ]);
  };

  return (
    <KeyboardScroll contentContainerStyle={styles.content}>
      {/* Profile */}
      <Card style={{ gap: 16 }}>
        <View style={styles.profile}>
          <Pressable onPress={changeAvatar} accessibilityLabel="Сменить аватар">
            <Avatar name={callsign || '?'} color={color} uri={s.avatar} size={64} />
            <View style={[styles.avatarEdit, { backgroundColor: color }]}>
              <Icon name="camera" size={14} color={C.accentInk} />
            </View>
          </Pressable>
          <View style={{ flex: 1, gap: 6 }}>
            <Eyebrow>Позывной</Eyebrow>
            <TextInput
              value={callsign}
              onChangeText={setCallsign}
              placeholder="Например: Гром"
              placeholderTextColor={C.faint}
              maxLength={24}
              style={styles.callsignInput}
              selectionColor={C.accent}
              returnKeyType="done"
              onSubmitEditing={() => callsignDirty && run(() => s.setCallsign(callsign))}
            />
            <View style={styles.tagRow}>
              <Text style={styles.tagLabel}>Тег команды</Text>
              <TextInput
                value={tag}
                onChangeText={(t) => setTag(cleanTag(t))}
                placeholder="GRIM"
                placeholderTextColor={C.faint}
                maxLength={TAG_MAX}
                autoCapitalize="characters"
                autoCorrect={false}
                style={styles.tagInput}
                selectionColor={C.accent}
                returnKeyType="done"
                onSubmitEditing={() => tagDirty && run(() => s.setTag(tag))}
              />
              {s.tag ? <Text style={styles.tagPreview} numberOfLines={1}>{withTag(s.callsign || 'Позывной', s.tag)}</Text> : null}
            </View>
          </View>
          {(callsignDirty || tagDirty) && (
            <Pressable
              style={styles.saveIcon}
              onPress={() =>
                run(async () => {
                  if (tagDirty) await s.setTag(tag);
                  if (callsignDirty) await s.setCallsign(callsign);
                })
              }
              accessibilityLabel="Сохранить позывной"
            >
              <Icon name="check" size={22} color={C.accentInk} />
            </Pressable>
          )}
        </View>

        <View style={{ gap: 10 }}>
          <Eyebrow>Роль · так вас видят на карте</Eyebrow>
          <Pressable
            onPress={() => {
              tap();
              setRolesOpen((v) => !v);
            }}
            accessibilityLabel={rolesOpen ? 'Свернуть роли' : 'Выбрать роль'}
            style={({ pressed }) => [styles.roleRow, pressed && { opacity: 0.7 }]}
          >
            <RoleIcon role={s.role} size={34} color={color} framed />
            <Text style={styles.roleTitle} numberOfLines={1}>
              {ROLES[s.role].title}
            </Text>
            <Text style={styles.roleAction}>{rolesOpen ? 'Свернуть' : 'Выбрать роль'}</Text>
            <Icon name={rolesOpen ? 'chevron-up' : 'chevron-down'} size={20} color={C.faint} />
          </Pressable>
          {rolesOpen && (
            <RolePicker
              value={s.role}
              color={color}
              onPick={(r) => {
                setRolesOpen(false);
                run(() => s.setRole(r));
              }}
            />
          )}
        </View>
      </Card>

      <AccountCard />

      <Card style={{ gap: 0, paddingVertical: 6 }}>
        <SettingRow
          icon={s.shareLocation ? 'access-point' : 'access-point-off'}
          title="Передавать позицию"
          sub={s.shareLocation ? 'Отряд видит вас на карте' : 'Вы скрыты от отряда'}
          value={s.shareLocation}
          onChange={(v) => run(() => s.setShareLocation(v))}
        />
        <View style={styles.divider} />
        <SettingRow
          icon={s.orderSound ? 'volume-high' : 'volume-off'}
          title="Звук приказов"
          sub={s.orderSound ? 'Вибрация и сигнал' : 'Только вибрация'}
          value={s.orderSound}
          onChange={(v) => run(() => s.setOrderSound(v))}
        />
        <View style={styles.divider} />
        <SettingRow
          icon={lte ? 'signal-4g' : 'signal-off'}
          title="Интернет (LTE)"
          sub={
            lte
              ? 'Позиции, чат и метки через сервер: весь отряд, сторона и штаб'
              : 'Выключен: с сервером ничего не обменивается, связь только через рацию. Ваши записи уйдут, когда включите'
          }
          value={lte}
          onChange={(v) => {
            if (!v && (!s.mesh.radio.device || s.mesh.radio.paused)) {
              Alert.alert('Без интернета и без рации', 'Отряд перестанет вас видеть, пока не включите интернет или рацию.');
            }
            setLte(v);
          }}
        />
        <View style={styles.divider} />
        <SettingRow
          icon={s.mesh.radio.paused ? 'radio-off' : 'radio-handheld'}
          title="Mesh (рация Meshtastic)"
          sub={
            !s.mesh.radio.supported
              ? 'Рации подключаются в приложении на телефоне и в Chrome / Edge на компьютере'
              : !s.mesh.radio.device
                ? 'Рация не выбрана: подключите её в карточке «Рация» ниже'
                : s.mesh.radio.paused
                  ? 'Выключено: рация не используется (остаётся в памяти)'
                  : s.mesh.radio.state === 'ready'
                    ? `На связи: ${s.mesh.radio.device.name}. Позиции, чат и метки по радио на километры`
                    : 'Подключаюсь к рации…'
          }
          value={Boolean(s.mesh.radio.device) && !s.mesh.radio.paused}
          disabled={!s.mesh.radio.supported || !s.mesh.radio.device}
          onChange={(v) => s.mesh.radio.setPaused(!v)}
        />
        <View style={styles.divider} />
        <SettingRow
          icon={s.background ? 'run-fast' : 'sleep'}
          title="Работа в фоне"
          sub={
            !BACKGROUND_SUPPORTED
              ? 'Только в приложении на телефоне'
              : s.background
                ? 'Позиция и связь работают с погасшим экраном. В шторке висит уведомление «GrimMap на связи»'
                : 'С погасшим экраном позиция перестаёт передаваться'
          }
          value={s.background}
          disabled={!BACKGROUND_SUPPORTED}
          onChange={(v) => run(() => s.setBackground(v))}
        />
        <View style={styles.divider} />
        <SettingRow
          icon={s.keepAwake ? 'cellphone-lock' : 'cellphone-off'}
          title="Не гасить экран"
          sub={
            s.keepAwake
              ? 'Позиция и связь работают всю игру. Расход батареи выше'
              : 'С погасшим экраном позиция и Bluetooth могут остановиться'
          }
          value={s.keepAwake}
          onChange={(v) => run(() => s.setKeepAwake(v))}
        />
        <View style={styles.divider} />
        <View style={styles.row}>
          <View style={[styles.rowIcon, trailMinutes > 0 && { backgroundColor: C.accentSoft, borderColor: C.lineStrong }]}>
            <Icon name="shoe-print" size={22} color={trailMinutes > 0 ? C.accent : C.dim} />
          </View>
          <View style={{ flex: 1, gap: 8 }}>
            <View>
              <Text style={styles.rowTitle}>Свой след</Text>
              <Text style={styles.sub}>Пунктир там, где вы прошли, чтобы вернуться тем же путём</Text>
            </View>
            <View style={styles.chips}>
              {TRAIL_CHOICES.map((m) => (
                <Pressable
                  key={m}
                  onPress={() => {
                    tap();
                    setTrailMinutes(m);
                  }}
                  style={[styles.chip, trailMinutes === m && styles.chipOn]}
                >
                  <Text style={[styles.chipText, trailMinutes === m && { color: C.accentInk }]}>
                    {m ? `${m} мин` : 'Выкл'}
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>
        </View>
        <View style={styles.divider} />
        <SettingRow
          icon="weather-night"
          title="Ночной режим"
          sub="Тёмно-красный экран: не слепит и не светит в темноте"
          value={night}
          onChange={setNight}
        />
        <View style={styles.divider} />
        <SettingRow
          icon={voice ? 'account-voice' : 'volume-off'}
          title="Голосовые подсказки"
          sub="Куда идти при ведении к точке и по маршруту, сигнал SOS — голосом, телефон можно убрать"
          value={voice}
          onChange={setVoice}
        />
        <View style={styles.volumeRow}>
          <Text style={styles.volumeLabel}>Громкость голоса и сигнала приказа</Text>
          <View style={styles.volumeChips}>
            {VOLUMES.map((v) => (
              <Pressable
                key={v}
                onPress={() => {
                  tap();
                  setVolume(v);
                  say(v === 1 ? 'Громкость сто процентов' : `Громкость ${Math.round(v * 100)} процентов`);
                }}
                style={[styles.volumeChip, Math.abs(volume - v) < 0.01 && styles.volumeChipOn]}
              >
                <Text style={[styles.volumeText, Math.abs(volume - v) < 0.01 && { color: C.accentInk }]}>
                  {Math.round(v * 100)}%
                </Text>
              </Pressable>
            ))}
          </View>
        </View>
        <View style={styles.divider} />
        <View style={styles.row}>
          <View style={[styles.rowIcon, s.gridMode !== 'off' && { backgroundColor: C.accentSoft, borderColor: C.lineStrong }]}>
            <Icon name={s.gridMode === 'snail' ? 'grid-large' : 'grid'} size={22} color={s.gridMode !== 'off' ? C.accent : C.dim} />
          </View>
          <View style={{ flex: 1, gap: 8 }}>
            <View>
              <Text style={styles.rowTitle}>Сетка на карте</Text>
              <Text style={styles.sub}>UTM по 1 км или улитка: квадраты 500 м, деление 3×3</Text>
            </View>
            <View style={styles.chips}>
              {(
                [
                  ['off', 'Нет'],
                  ['utm', 'UTM'],
                  ['snail', 'Улитка'],
                ] as const
              ).map(([m, label]) => (
                <Pressable
                  key={m}
                  onPress={() => {
                    tap();
                    s.setGridMode(m);
                  }}
                  style={[styles.chip, s.gridMode === m && styles.chipOn]}
                >
                  <Text style={[styles.chipText, s.gridMode === m && { color: C.accentInk }]}>{label}</Text>
                </Pressable>
              ))}
            </View>
          </View>
        </View>
      </Card>

      <RadioCard radio={s.mesh.radio} inTeam={Boolean(s.teamId)} peers={s.mesh.radioPeers} />

      <Card style={{ gap: 0, paddingVertical: 6 }}>
        <LinkRow icon="map-plus" title="Карты полигона" sub="Импорт KMZ, KML, GPX, GeoJSON" onPress={() => router.push('/maps')} />
        <View style={styles.divider} />
        <LinkRow icon="history" title="Записи игр" sub="Маршруты и тепловая карта" onPress={() => router.push('/replay')} />
      </Card>

      {crash && (
        <Card style={{ gap: 10, borderColor: C.danger + '66' }}>
          <Eyebrow>Последняя ошибка</Eyebrow>
          <Text style={styles.crash} selectable numberOfLines={8}>
            {crash}
          </Text>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Button
              title="Отправить"
              icon="share-variant"
              kind="secondary"
              style={{ flex: 1, minHeight: 44 }}
              onPress={() => Share.share({ message: `GrimMap v${Constants.expoConfig?.version}\n${crash}` })}
            />
            <Button
              title="Очистить"
              kind="ghost"
              style={{ minHeight: 44 }}
              onPress={() => clearLastError().then(() => setCrash(null))}
            />
          </View>
        </Card>
      )}

      <Card style={{ gap: 0, paddingVertical: 6 }}>
        <LinkRow
          icon="shield-lock-outline"
          title="Политика конфиденциальности"
          sub="Какие данные хранятся и где"
          onPress={() => Linking.openURL(PRIVACY_URL).catch(() => {})}
        />
        {s.firebaseEnabled && (
          <>
            <View style={styles.divider} />
            <LinkRow
              icon="account-remove-outline"
              title="Удалить мои данные"
              sub="Сообщения, маршруты, аватар, участие в отряде и профиль"
              onPress={() =>
                confirmDestructive(
                  'Удалить мои данные?',
                  'Ваши сообщения в чате, маршруты записей и аватар будут удалены, вы выйдете из отряда, а позывной и личные метки сотрутся с телефона. Скачанные карты останутся. Отменить нельзя.',
                  'Удалить',
                  () =>
                    run(async () => {
                      await s.deleteMyData();
                      Alert.alert('Данные удалены', 'Можно начать заново: задайте позывной и вступите в отряд.');
                    })
                )
              }
            />
          </>
        )}
      </Card>

      <UpdatesCard />
      <ConnectionCheck />

      <Text style={styles.version}>
        GRIMMAP v{Constants.expoConfig?.version ?? '—'}
      </Text>
      {cropping && (
        <AvatarCropper
          photo={cropping}
          busy={busy}
          onCancel={() => setCropping(null)}
          onDone={(rect) =>
            run(async () => {
              await s.setAvatar(await cropAvatar(cropping, rect));
              setCropping(null);
            })
          }
        />
      )}
    </KeyboardScroll>
  );
}

function SettingRow({
  icon,
  title,
  sub,
  value,
  onChange,
  disabled,
}: {
  icon: IconName;
  title: string;
  sub: string;
  value: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <View style={styles.row}>
      <View style={[styles.rowIcon, value && { backgroundColor: C.accentSoft, borderColor: C.lineStrong }]}>
        <Icon name={icon} size={22} color={value ? C.accent : C.dim} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.rowTitle}>{title}</Text>
        <Text style={styles.sub}>{sub}</Text>
      </View>
      <Switch
        value={value}
        onValueChange={onChange}
        disabled={disabled}
        trackColor={{ true: C.accent, false: C.elevated }}
        thumbColor="#fff"
      />
    </View>
  );
}

function LinkRow({ icon, title, sub, onPress }: { icon: IconName; title: string; sub: string; onPress: () => void }) {
  return (
    <Pressable
      style={({ pressed }) => [styles.row, pressed && { opacity: 0.7 }]}
      onPress={() => {
        tap();
        onPress();
      }}
    >
      <View style={styles.rowIcon}>
        <Icon name={icon} size={22} color={C.dim} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.rowTitle}>{title}</Text>
        <Text style={styles.sub}>{sub}</Text>
      </View>
      <Icon name="chevron-right" size={20} color={C.faint} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  roleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: R.md,
    borderWidth: 1,
    borderColor: C.line,
    backgroundColor: C.elevated,
  },
  roleTitle: { flex: 1, color: C.text, fontSize: 15, fontFamily: F.semibold },
  roleAction: { color: C.accent, fontSize: 13, fontFamily: F.semibold },
  content: { padding: 16, gap: 14, paddingBottom: 32, width: '100%', maxWidth: 640, alignSelf: 'center' },
  profile: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  avatarEdit: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: C.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  callsignInput: { color: C.text, fontSize: 22, fontFamily: F.bold, padding: 0 },
  volumeRow: { gap: 8, paddingBottom: 10, paddingLeft: 56 },
  volumeLabel: { color: C.dim, fontSize: 12, fontFamily: F.regular },
  volumeChips: { flexDirection: 'row', gap: 8 },
  volumeChip: {
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: R.pill,
    borderWidth: 1,
    borderColor: C.line,
    backgroundColor: C.elevated,
  },
  volumeChipOn: { backgroundColor: C.accent, borderColor: C.accent },
  volumeText: { color: C.text, fontSize: 13, fontFamily: F.semibold },
  tagRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  tagLabel: { color: C.dim, fontSize: 12, fontFamily: F.regular },
  tagInput: {
    color: C.text,
    fontSize: 14,
    fontFamily: F.mono,
    minWidth: 64,
    paddingVertical: 3,
    paddingHorizontal: 8,
    borderRadius: R.sm,
    borderWidth: 1,
    borderColor: C.line,
    backgroundColor: C.elevated,
  },
  tagPreview: { color: C.faint, fontSize: 12, fontFamily: F.regular, flexShrink: 1 },
  saveIcon: {
    width: 40,
    height: 40,
    borderRadius: R.md,
    backgroundColor: C.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
  rowIcon: {
    width: 44,
    height: 44,
    borderRadius: R.md,
    borderWidth: 1,
    borderColor: C.line,
    backgroundColor: C.elevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowTitle: { color: C.text, fontSize: 16, fontFamily: F.semibold },
  sub: { color: C.dim, fontSize: 13, fontFamily: F.regular, marginTop: 1 },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: C.line },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    paddingHorizontal: 14,
    minHeight: 32,
    paddingVertical: 4,
    borderRadius: R.sm,
    borderWidth: 1,
    borderColor: C.lineStrong,
    backgroundColor: C.elevated,
    justifyContent: 'center',
  },
  chipOn: { backgroundColor: C.accent, borderColor: C.accent },
  chipText: { color: C.text, fontFamily: F.semibold, fontSize: 13 },
  crash: { color: C.dim, fontFamily: F.mono, fontSize: 11 },
  version: { color: C.faint, fontFamily: F.mono, fontSize: 11, letterSpacing: 1.5, textAlign: 'center' },
});
