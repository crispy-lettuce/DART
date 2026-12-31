import { useLiveQuery } from 'dexie-react-hooks';
import { useCallback } from 'react';
import { db } from './index';
import { latestUnfinished, listElsewhere, listUnfinished, loadGame, recentFinished } from './games';
import { historyRows } from './history';
import { defaultOpponent, loadCompare } from './compare';
import { playedHere } from './matches';
import { loadProfile } from './profile';
import { listPlayers } from './players';
import { SETTING_DEFAULTS, type SettingKey, type SettingValue, setSetting } from './settings';

const LOADING = Symbol('loading');

/**
 * A setting, live from the database, with a setter. Shows the default until loaded;
 * the third value says whether it has loaded.
 */
export function useSetting<K extends SettingKey>(key: K): [SettingValue<K>, (v: SettingValue<K>) => void, boolean] {
  const row = useLiveQuery(() => db.settings.get(key).then((r) => r ?? null), [key], LOADING);
  const loaded = row !== LOADING;
  const value = row === LOADING || row === null ? SETTING_DEFAULTS[key] : (row.value as SettingValue<K>);
  const set = useCallback((v: SettingValue<K>) => void setSetting(db, key, v), [key]);
  return [value, set, loaded];
}

export function usePlayers(includeArchived = false) {
  return useLiveQuery(() => listPlayers(db, includeArchived), [includeArchived]);
}

export function useLatestUnfinished() {
  return useLiveQuery(() => latestUnfinished(db), []);
}

export function useUnfinished() {
  return useLiveQuery(() => listUnfinished(db), []);
}

/** Unfinished remote matches being played on other phones. */
export function useElsewhere() {
  return useLiveQuery(() => listElsewhere(db), []);
}

/** Whether a match can be played on here (see `playedHere`). `undefined` while loading. */
export function usePlayedHere(id: string) {
  return useLiveQuery(async () => {
    const g = await db.games.get(id);
    return g === undefined || (await playedHere(db, g));
  }, [id]);
}

export function useRecentFinished(limit = 5) {
  return useLiveQuery(() => recentFinished(db, limit), [limit]);
}

export function useHistory() {
  return useLiveQuery(() => historyRows(db), []);
}

/** One game with its events, live, so a screen updates after an edit. `null` means not found. */
export function useLiveGame(id: string) {
  return useLiveQuery(async () => (await loadGame(db, id)) ?? null, [id]);
}

/** Two players and their finished matches, live. `null` means one of them isn't on this device. */
export function useCompare(aId: string, bId: string) {
  return useLiveQuery(async () => (await loadCompare(db, aId, bId)) ?? null, [aId, bId]);
}

/** Who to compare a player with by default (see `defaultOpponent`). `undefined` while loading. */
export function useDefaultOpponent(playerId: string) {
  return useLiveQuery(() => (playerId ? defaultOpponent(db, playerId) : Promise.resolve(null)), [playerId]);
}

/** Several players' finished matches, live, in the order asked. A player who isn't on this device is `null`. */
export function useProfiles(playerIds: readonly string[]) {
  const key = playerIds.join('|');
  return useLiveQuery(
    async () => Promise.all(playerIds.map(async (id) => (id ? ((await loadProfile(db, id)) ?? null) : null))),
    [key],
  );
}

/** A player's finished matches, live. `null` means there is no such player. */
export function useProfile(playerId: string) {
  return useLiveQuery(async () => (await loadProfile(db, playerId)) ?? null, [playerId]);
}
