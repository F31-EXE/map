import AsyncStorage from '@react-native-async-storage/async-storage';

export const KEYS = {
  callsign: 'tacmap.callsign',
  teamId: 'tacmap.teamId',
  /** Squads this phone has been in (src/lib/pastTeams.ts). */
  pastTeams: 'tacmap.pastTeams',
  /** My friend code once the card exists (src/state/friends.tsx). */
  friendCode: 'tacmap.friendCode',
  /** How this account is signed in: { provider: 'apple' | 'vk', name } (src/state/account.ts). */
  account: 'tacmap.account',
  shareLocation: 'tacmap.shareLocation',
  baseLayer: 'tacmap.baseLayer',
  role: 'tacmap.role',
  avatar: 'tacmap.avatar',
  orderSound: 'tacmap.orderSound',
  // Historical key name: these used to be "solo" markers.
  personalMarkers: 'tacmap.soloMarkers',
  overlays: 'tacmap.overlays',
  sideId: 'tacmap.sideId',
  sideColors: 'tacmap.sideColors',
  sideShowAll: 'tacmap.sideShowAll',
  grid: 'tacmap.grid',
  status: 'tacmap.status',
  mesh: 'tacmap.mesh',
  /** Internet (LTE) channel on/off: off = Firestore offline, data only over the radio. */
  lte: 'tacmap.lte',
  /** The Meshtastic radio link paused by hand (the device stays remembered). */
  radioOff: 'tacmap.radioOff',
  keepAwake: 'tacmap.keepAwake',
  offlineAreas: 'tacmap.offlineAreas',
  background: 'tacmap.background',
  pendingTracks: 'tacmap.pendingTracks',
  /** The first-launch "download your area" offer was shown. */
  regionPrompted: 'tacmap.regionPrompted',
  /** Team game: last scored minute per control zone. */
  zoneTicks: 'tacmap.zoneTicks',
  /** Active recording of the squad as last seen, for starting up without a connection. */
  recording: 'tacmap.recording',
  /** Mortar range and test shots (src/lib/mortar.ts). */
  mortar: 'tacmap.mortar',
  /** Fixed mortar firing position, or null to fire from the GPS position. */
  mortarPos: 'tacmap.mortarPos',
  /** Meshtastic radio picked in settings ({ id, name }), reconnected on start. */
  radio: 'tacmap.radio',
  /** Where my position comes from: 'phone' | 'auto' | 'radio' (src/lib/gpsSource.ts). */
  gpsSource: 'tacmap.gpsSource',
  /** The radio's own GPS settings before GrimMap sped them up: {device, interval, flags}. */
  radioGpsBackup: 'tacmap.radioGpsBackup',
  /** Snail grid origin when not in a squad (in a squad it's on the team doc). */
  gridOrigin: 'tacmap.gridOrigin',
  /** Night mode: red, dimmed screen. */
  night: 'tacmap.night',
  /** HQ panel on wide screens shown. */
  hq: 'tacmap.hq',
  /** Map buttons folded away for a bigger map. */
  toolsHidden: 'tacmap.toolsHidden',
  /** Team tag before the callsign («[GRIM] Гром»). */
  tag: 'tacmap.tag',
  /** Spoken navigation hints and SOS alerts. */
  voice: 'tacmap.voice',
  /** Volume of voice hints and the order chirp, 0.1–1. */
  volume: 'tacmap.volume',
  /** Own trail: minutes shown (0 = off) and the crumbs of the last hour. */
  trailMinutes: 'tacmap.trailMinutes',
  trail: 'tacmap.trail',
  /** Squad maps this phone removed: not downloaded again automatically. */
  sharedMapsDismissed: 'tacmap.sharedMapsDismissed',
  /** Big game this phone is a game tech in. */
  techGame: 'tacmap.techGame',
  /** Game tech's map: every fighter, or commanders only. */
  techShowAll: 'tacmap.techShowAll',
  /** Downloaded offline schematic regions (see src/services/vectorRegions.ts). */
  vectorRegions: 'tacmap.vectorRegions',
  // Side whose HQ I joined with its code.
  hqSide: 'tacmap.hqSide',
} as const;

export async function loadJson<T>(key: string, fallback: T): Promise<T> {
  try {
    const raw = await AsyncStorage.getItem(key);
    return raw == null ? fallback : (JSON.parse(raw) as T);
  } catch {
    return fallback;
  }
}

export async function saveJson(key: string, value: unknown): Promise<void> {
  await AsyncStorage.setItem(key, JSON.stringify(value));
}

export function newId(): string {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}
