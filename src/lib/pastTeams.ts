/**
 * Squads this phone has been in, newest first, so a fighter who left or forgot the code
 * gets back with one tap. Kept on the phone only (`KEYS.pastTeams`): reinstalling the app
 * loses it, hence the text export. Pure, tested in test/pastTeams.test.ts.
 */
export type PastTeam = { id: string; code: string; name: string; seen: number };

export const MAX_PAST_TEAMS = 12;

/** Adds or refreshes a squad (by id), newest first, at most MAX_PAST_TEAMS. */
export function rememberTeam(list: PastTeam[], t: PastTeam): PastTeam[] {
  if (!t.id || !t.code) return list;
  const rest = list.filter((x) => x.id !== t.id && x.code !== t.code);
  return [t, ...rest].sort((a, b) => b.seen - a.seen).slice(0, MAX_PAST_TEAMS);
}

export function forgetTeam(list: PastTeam[], id: string): PastTeam[] {
  return list.filter((x) => x.id !== id);
}

/** Whether a stored value is a usable list (AsyncStorage may hold anything). */
export function parsePastTeams(v: unknown): PastTeam[] {
  if (!Array.isArray(v)) return [];
  return v
    .filter((x) => x && typeof x.id === 'string' && typeof x.code === 'string' && typeof x.name === 'string')
    .map((x) => ({ id: x.id, code: x.code, name: x.name, seen: typeof x.seen === 'number' ? x.seen : 0 }))
    .slice(0, MAX_PAST_TEAMS);
}

/** «Мои отряды в GrimMap» as text to keep outside the app (e.g. a messenger's saved messages). */
export function pastTeamsText(list: PastTeam[]): string {
  return ['Мои отряды в GrimMap (вступить: «Отряд» → «Вступить» → код):', ...list.map((t) => `${t.name} — ${t.code}`)].join('\n');
}
