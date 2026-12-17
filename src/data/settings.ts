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
  /** X01: a voice calls each visit ("One hundred and eighty!") and the end of a leg. */
  caller: false,
  /** With the caller on: "You require 32" when the next player is on a finish. */
  callRequire: true,
  /** The phone voice the caller uses; empty for the phone's British English voice if it has one. */
  callerVoice: '',
  /** X01: the three-dart average on the player cards. */
  showAverage: true,
  /** Larger text and stronger contrast. */
  accessible: false,
  /** Keep the screen on during a game. */
  keepAwake: true,
  /** Left-handed: Submit on the left of the pads, Undo and Miss to the right. */
  leftHanded: false,
  /** X01 and Cricket: a splash when a leg or the match is won, before the summary (docs/CELEBRATIONS.md). */
  celebrations: !automated(),
  /** X01: a moment on screen after a 180, a bullseye, three misses or a new match high. */
  notableShots: !automated(),
};

/**
 * A browser driven by a test script (Playwright sets `navigator.webdriver`). The celebrations
 * start off there so scripted games aren't interrupted; a test turns them on in Settings.
 */
function automated(): boolean {
  return typeof navigator !== 'undefined' && navigator.webdriver === true;
}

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
