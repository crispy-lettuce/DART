import { createDb } from './db';

/** The app's database. Tests create their own with createDb(name). */
export const db = createDb();

export * from './db';
export * from './games';
export * from './health';
export * from './players';
export * from './settings';
