import { useSyncExternalStore } from 'react';
import { db } from '../index';
import { createSyncer } from './engine';
import { createRemote } from './remote';

/** The app's backup engine. */
export const syncer = createSyncer(db, createRemote());

export function useSyncStatus() {
  return useSyncExternalStore(
    (cb) => syncer.subscribe(cb),
    () => syncer.getStatus(),
  );
}

export * from './engine';
export * from './vault';
export { RemoteError, type Remote } from './remote';
