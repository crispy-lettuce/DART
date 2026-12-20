import { Dexie, type EntityTable, type Table } from 'dexie';
import type {
  AtcSettings,
  BobsSettings,
  CheckoutSettings,
  CricketSettings,
  DoublesSettings,
  GameEvent,
  HalveItSettings,
  KillerSettings,
  RandomCheckoutSettings,
  ScoreSettings,
  ShanghaiSettings,
  SinglesSettings,
  NumberSegment,
  Participant,
  X01Settings,
} from '../engine';

/** A saved player profile. Archived players keep their history but are hidden from setup. */
export interface PlayerRecord {
  id: string;
  name: string;
  /** Preferred finishing double, 1–20 or 25 for the bull. */
  preferredDouble?: NumberSegment | 25;
  archived: boolean;
  createdAt: number;
  /** Last change, for backup merging. Older records fall back to createdAt. */
  updatedAt?: number;
  /** The account this player is linked to, once someone signs in as them. */
  userId?: string;
  /**
   * Set when the user deletes an archived player: they are hidden everywhere and have no profile,
   * stats or records. The record stays (with the date) so the deletion reaches other devices through
   * backup, like a deleted match. Their matches stay, with the name they were played under.
   */
  deletedAt?: number;
}

export type GameStatus = 'inProgress' | 'finished' | 'abandoned';

interface GameRecordBase {
  id: string;
  participants: Participant[];
  /** Display names by member id, frozen at setup (guests have no player record). */
  names: Record<string, string>;
  status: GameStatus;
  startedAt: number;
  updatedAt: number;
  endedAt?: number;
  /** Winning participant id. */
  winner?: string;
  /** One line for Home and history, e.g. "Alex 121 · Sam 87". */
  summary: string;
  /** A name the user gave the match, shown in history. */
  title?: string;
  /** Set when the user deletes the match: it is hidden everywhere and the deletion is backed up like any change. */
  deletedAt?: number;
  /** A live remote match (docs/REMOTE.md): its code, and whether this device hosted or joined. */
  remote?: { code: string; role: 'host' | 'guest' };
}

/** A match of any game. `type` says which, and the settings follow it. */
export type GameRecord =
  | (GameRecordBase & { type: 'x01'; settings: X01Settings })
  | (GameRecordBase & { type: 'cricket'; settings: CricketSettings })
  | (GameRecordBase & { type: 'atc'; settings: AtcSettings })
  | (GameRecordBase & { type: 'doubles'; settings: DoublesSettings })
  | (GameRecordBase & { type: 'bobs27'; settings: BobsSettings })
  | (GameRecordBase & { type: 'singles'; settings: SinglesSettings })
  | (GameRecordBase & { type: 'shanghai'; settings: ShanghaiSettings })
  | (GameRecordBase & { type: 'halveit'; settings: HalveItSettings })
  | (GameRecordBase & { type: 'checkout121'; settings: CheckoutSettings })
  | (GameRecordBase & { type: 'score'; settings: ScoreSettings })
  | (GameRecordBase & { type: 'randomcheckout'; settings: RandomCheckoutSettings })
  | (GameRecordBase & { type: 'killer'; settings: KillerSettings });

/** One event of a game's log. The log is append-only. */
export interface EventRecord {
  gameId: string;
  seq: number;
  event: GameEvent<
    | X01Settings
    | CricketSettings
    | AtcSettings
    | DoublesSettings
    | BobsSettings
    | SinglesSettings
    | ShanghaiSettings
    | HalveItSettings
    | CheckoutSettings
    | ScoreSettings
    | RandomCheckoutSettings
    | KillerSettings
  >;
}

/** Half-typed keypad digits, saved on every key press. */
export interface DraftRecord {
  gameId: string;
  digits: string;
  updatedAt: number;
}

/** A record waiting to be backed up. `rev` goes up each time it is marked, so a change made during an upload isn't lost. */
export interface OutboxRecord {
  id: string;
  kind: 'player' | 'game' | 'event';
  key: string;
  rev: number;
}

/** A person signed in on this device. Their matches sync to their own account. */
export interface AccountRecord {
  userId: string;
  email: string;
  /** The local player that is this person, once they have been linked to one. */
  playerId: string | null;
  /** Null while signed out (the person stays linked, and can sign in again). */
  session: { accessToken: string; refreshToken: string; expiresAt: number } | null;
  /** How far through the account's changes this device has pulled. */
  cursor: number;
  lastSync: number | null;
  addedAt: number;
}

/** What has already been sent to an account, so only changes go up next time. */
export interface PushedRecord {
  /** `${userId}|player:${id}` or `${userId}|game:${id}` */
  id: string;
  /** The client timestamp of the record last sent or received (players and games). */
  ts: number;
  /** For games: the highest event number sent or received. */
  seq: number;
}

/**
 * Someone with a DART account (any member, not only people signed in here), as last fetched
 * from the server. Lets players be picked for a match without signing in on this device.
 */
export interface MemberRecord {
  userId: string;
  /** The player their account is linked to, or null if they have never been set up. */
  player: PlayerRecord | null;
  /** Only known while they have no player, so they can be told apart. */
  email: string | null;
  /** How far through their account this device has read (accounts are readable by every member). */
  cursor?: number;
}

export interface SettingRecord {
  key: string;
  value: unknown;
}

export type DartDb = Dexie & {
  players: EntityTable<PlayerRecord, 'id'>;
  games: EntityTable<GameRecord, 'id'>;
  events: Table<EventRecord, [string, number]>;
  drafts: EntityTable<DraftRecord, 'gameId'>;
  settings: EntityTable<SettingRecord, 'key'>;
  outbox: EntityTable<OutboxRecord, 'id'>;
  accounts: EntityTable<AccountRecord, 'userId'>;
  acctPushed: EntityTable<PushedRecord, 'id'>;
  members: EntityTable<MemberRecord, 'userId'>;
};

export function createDb(name = 'dart'): DartDb {
  const db = new Dexie(name) as DartDb;
  db.version(1).stores({
    players: 'id, name',
    games: 'id, status, startedAt, updatedAt',
    events: '[gameId+seq], gameId',
    drafts: 'gameId',
    settings: 'key',
  });
  db.version(2).stores({ outbox: 'id' });
  db.version(3).stores({ accounts: 'userId, addedAt', acctPushed: 'id' });
  db.version(4).stores({ members: 'userId' });
  return db;
}
