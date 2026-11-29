import 'fake-indexeddb/auto';
import { describe, expect, test } from 'vitest';
import { createDb } from './db';
import { StorageTimeout, checkStorage, withTimeout } from './health';

describe('storage watchdog', () => {
  test('a hung operation is reported instead of waiting forever', async () => {
    const never = new Promise<void>(() => undefined);
    await expect(withTimeout(never, 'Saving', 20)).rejects.toBeInstanceOf(StorageTimeout);
    await expect(withTimeout(never, 'Saving', 20)).rejects.toThrow(/Saving did not finish/);
  });

  test('a finished or failed operation passes through', async () => {
    expect(await withTimeout(Promise.resolve(5), 'x')).toBe(5);
    await expect(withTimeout(Promise.reject(new Error('boom')), 'x')).rejects.toThrow('boom');
    // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors
    await expect(withTimeout(Promise.reject('plain'), 'x')).rejects.toThrow('plain');
  });

  test('a working database passes the check', async () => {
    const db = createDb('health-ok');
    await expect(checkStorage(db)).resolves.toBeUndefined();
    db.close();
    await db.delete();
  });
});
