import type { DartDb } from './db';

export type Theme = 'system' | 'day' | 'night';
export type EntryMode = 'keypad' | 'darts';
/** How darts are entered one by one: a grid of numbers, or by tapping a dartboard. */
export type DartStyle = 'grid' | 'board';

/** Every app setting with its default. */
export const SETTING_DEFAULTS = {
  theme: 'system' as Theme,
  showCheckout: true,
  autoSubmit: false,
  confirmGameShot: true,
  vibrate: true,
  'x01.entryMode': 'keypad' as EntryMode,
  'x01.dartStyle': 'grid' as DartStyle,
  /** Cricket: tap the marks grid, or the dartboard. */
  'cricket.dartStyle': 'grid' as DartStyle,
  /** Practice games: the number grid, or the dartboard. */
  'practice.dartStyle': 'grid' as DartStyle,
};

export type SettingKey = keyof typeof SETTING_DEFAULTS;
export type SettingValue<K extends SettingKey> = (typeof SETTING_DEFAULTS)[K];

export async function getSetting<K extends SettingKey>(db: DartDb, key: K): Promise<SettingValue<K>> {
  const row = await db.settings.get(key);
  return row === undefined ? SETTING_DEFAULTS[key] : (row.value as SettingValue<K>);
}

export async function setSetting<K extends SettingKey>(db: DartDb, key: K, value: SettingValue<K>): Promise<void> {
  await db.settings.put({ key, value });
}

/** Free-form stored values (e.g. the last X01 setup), outside the typed settings. */
export async function getValue<T>(db: DartDb, key: string): Promise<T | undefined> {
  return (await db.settings.get(key))?.value as T | undefined;
}

export async function setValue(db: DartDb, key: string, value: unknown): Promise<void> {
  await db.settings.put({ key, value });
}
