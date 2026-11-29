import { useLiveQuery } from 'dexie-react-hooks';
import { useCallback } from 'react';
import { db } from './index';
import { latestUnfinished, listUnfinished, recentFinished } from './games';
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

export function useRecentFinished(limit = 5) {
  return useLiveQuery(() => recentFinished(db, limit), [limit]);
}
