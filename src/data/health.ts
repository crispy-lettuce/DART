import type { DartDb } from './db';

export class StorageTimeout extends Error {
  constructor(what: string, ms: number) {
    super(`${what} did not finish in ${Math.round(ms / 1000)} seconds. The browser's storage is not responding.`);
    this.name = 'StorageTimeout';
  }
}

/** Rejects if a storage operation hangs, instead of waiting forever. */
export function withTimeout<T>(work: Promise<T>, what: string, ms = 6000): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new StorageTimeout(what, ms)), ms);
    work.then(
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      (e: unknown) => {
        clearTimeout(timer);
        reject(e instanceof Error ? e : new Error(String(e)));
      },
    );
  });
}

/** A small write and read-back, to find out whether storage is working at all. */
export async function checkStorage(db: DartDb, ms = 6000): Promise<void> {
  await withTimeout(
    (async () => {
      await db.open();
      await db.settings.put({ key: 'health', value: Date.now() });
      await db.settings.get('health');
    })(),
    'Checking storage',
    ms,
  );
}

export const STORAGE_HELP = 'Close DART completely (swipe it away) and open it again. If it keeps happening, tell me.';
