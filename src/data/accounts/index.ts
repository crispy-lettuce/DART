import { useLiveQuery } from 'dexie-react-hooks';
import { useSyncExternalStore } from 'react';
import { db } from '../index';
import { createAuthClient } from './auth';
import { createAccountRemote } from './remote';
import { createAccountSyncer } from './sync';

/** The app's account sync: the people signed in on this device. */
export const accountSyncer = createAccountSyncer(db, createAuthClient(), createAccountRemote());

/** Everyone with an account, as last fetched (empty until someone has signed in here). */
export function useMembers() {
  return useLiveQuery(() => db.members.toArray(), []);
}

/** The people signed in (or signed out but remembered) on this device, oldest first. */
export function useAccounts() {
  return useLiveQuery(() => db.accounts.orderBy('addedAt').toArray(), []);
}

export function useAccountStatus(userId: string) {
  return useSyncExternalStore(
    (cb) => accountSyncer.subscribe(cb),
    () => accountSyncer.getStatus(userId),
  );
}

export { startAccountSync, type AccountStatus, type AccountSyncer, type PersonChoice } from './sync';
export { AuthError, looksLikeEmail, normaliseEmail } from './auth';
