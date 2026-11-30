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
  return db;
}
