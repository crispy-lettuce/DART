import { useLiveQuery } from 'dexie-react-hooks';
import { useCallback } from 'react';
import { db } from './index';
import { latestUnfinished, recentFinished } from './games';
import { listPlayers } from './players';
import { SETTING_DEFAULTS, type SettingKey, type SettingValue, setSetting } from './settings';

/** A setting, live from the database, with a setter. Shows the default until loaded. */
export function useSetting<K extends SettingKey>(key: K): [SettingValue<K>, (v: SettingValue<K>) => void] {
  const row = useLiveQuery(() => db.settings.get(key), [key]);
  const value = row === undefined ? SETTING_DEFAULTS[key] : (row.value as SettingValue<K>);
  const set = useCallback((v: SettingValue<K>) => void setSetting(db, key, v), [key]);
  return [value, set];
}

export function usePlayers(includeArchived = false) {
  return useLiveQuery(() => listPlayers(db, includeArchived), [includeArchived]);
}

export function useLatestUnfinished() {
  return useLiveQuery(() => latestUnfinished(db), []);
}

export function useRecentFinished(limit = 5) {
  return useLiveQuery(() => recentFinished(db, limit), [limit]);
}
