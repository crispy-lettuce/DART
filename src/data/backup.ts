import { describeFormat, describeRules, label, replayX01 } from '../engine';
import type { DartDb, EventRecord, GameRecord, PlayerRecord } from './db';
import { loadEvents, participantName } from './games';
import { x01Log } from './rules';
import { matchTitle } from './history';
import { listMatches } from './matches';
import { type ApplyResult, applyPulled } from './sync/engine';
import { eventKey } from './sync/outbox';
import type { PulledItem } from './sync/remote';

/**
 * A backup file: every player, match and event on the device, as JSON. Settings and the
 * backup recovery code are left out. Importing adds to what is on the device (nothing is
 * removed), with the same rules as automatic backup.
 */
export const BACKUP_FORMAT = 'dart-backup';
export const BACKUP_VERSION = 1;

export interface BackupFile {
  format: typeof BACKUP_FORMAT;
  version: number;
  exportedAt: string;
  app: string;
  players: PlayerRecord[];
  games: GameRecord[];
  events: EventRecord[];
}

export async function buildBackup(db: DartDb, app: string, now = Date.now()): Promise<BackupFile> {
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: new Date(now).toISOString(),
    app,
    players: await db.players.toArray(),
    games: await db.games.toArray(),
    events: await db.events.toArray(),
  };
}

const two = (n: number) => String(n).padStart(2, '0');
/** The date where the player is, not in UTC (an hour behind the UK all summer). */
const ymd = (ms: number) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
};
const ymdHm = (ms: number) => {
  const d = new Date(ms);
  return `${ymd(ms)} ${two(d.getHours())}:${two(d.getMinutes())}`;
};
export const backupFileName = (now = Date.now()) => `dart-backup-${ymd(now)}.json`;
export const csvFileName = (now = Date.now()) => `dart-visits-${ymd(now)}.csv`;

export type ParsedBackup =
  { ok: true; backup: BackupFile; matches: number; players: number } | { ok: false; error: string };

/** Reads and checks a backup file's text. */
export function parseBackup(text: string): ParsedBackup {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, error: "That file isn't a DART backup (it isn't JSON)." };
  }
  const b = raw as Partial<BackupFile> | null;
  if (!b || typeof b !== 'object' || b.format !== BACKUP_FORMAT) {
    return { ok: false, error: "That file isn't a DART backup." };
  }
  if (typeof b.version !== 'number' || b.version > BACKUP_VERSION) {
    return { ok: false, error: 'That backup was made by a newer version of DART. Update the app and try again.' };
  }
  if (!Array.isArray(b.players) || !Array.isArray(b.games) || !Array.isArray(b.events)) {
    return { ok: false, error: 'That backup file is incomplete.' };
  }
  const backup = b as BackupFile;
  return {
    ok: true,
    backup,
    matches: backup.games.filter((g) => g && g.deletedAt === undefined).length,
    players: backup.players.filter((p) => p && !p.archived && p.deletedAt === undefined).length,
  };
}

/** Adds a backup's players and matches to this device. Newer local changes are kept. */
export function importBackup(db: DartDb, backup: BackupFile): Promise<ApplyResult> {
  const items: PulledItem[] = [
    ...backup.players.map((p) => ({
      kind: 'player' as const,
      key: p.id,
      data: p,
      ts: p.updatedAt ?? p.createdAt,
      seq: 0,
    })),
    ...backup.games.map((g) => ({ kind: 'game' as const, key: g.id, data: g, ts: g.updatedAt, seq: 0 })),
    ...backup.events.map((e) => ({
      kind: 'event' as const,
      key: eventKey(e.gameId, e.seq),
      data: e,
      ts: e.event.createdAt ?? 0,
      seq: 0,
    })),
  ];
  return applyPulled(db, items, true);
}

/**
 * Deletes every player, match and event on this device, and signs everyone out. Settings stay.
 * Signing in again starts afresh, so it brings back what the account holds; left signed in, the
 * device would think it already had everything, and people would be linked to players that are gone.
 */
export async function deleteAllData(db: DartDb): Promise<void> {
  const tables = [db.players, db.games, db.events, db.drafts, db.outbox, db.accounts, db.acctPushed, db.members];
  await db.transaction('rw', tables, async () => {
    await Promise.all(tables.map((t) => t.clear()));
  });
}

const cell = (v: string | number): string => {
  const s = String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** One row per visit of every match, for spreadsheets. */
export async function buildCsv(db: DartDb): Promise<string> {
  const header = [
    'Date',
    'Match',
    'Start score',
    'Format',
    'Rules',
    'Status',
    'Set',
    'Leg',
    'Visit',
    'Player',
    'Thrower',
    'Entry',
    'Darts',
    'Darts thrown',
    'Scored',
    'Bust',
    'Checkout',
    'Left',
  ];
  const rows: string[] = [header.join(',')];
  const games = (await listMatches(db)).sort((a, b) => a.startedAt - b.startedAt);
  for (const g of games) {
    // The CSV is a visit-by-visit X01 scoresheet; other games are in the JSON backup.
    if (g.type !== 'x01') continue;
    let state;
    try {
      state = replayX01(x01Log(await loadEvents(db, g.id))).state;
    } catch {
      continue;
    }
    const date = ymdHm(g.startedAt);
    for (const leg of state.legs) {
      leg.visits.forEach((v, i) => {
        const p = g.participants[v.participant];
        rows.push(
          [
            date,
            matchTitle(g),
            g.settings.startScore,
            describeFormat(g.settings.format),
            describeRules(g.settings),
            g.status,
            leg.setNo,
            leg.legNo,
            i + 1,
            p ? participantName(g.names, p) : '',
            g.names[v.thrower] ?? v.thrower,
            v.entry,
            v.darts
              .filter((d) => !d.auto)
              .map((d) => label(d.dart))
              .join(' '),
            v.dartsThrown,
            v.points,
            v.bust ? 'yes' : '',
            v.checkout ? 'yes' : '',
            v.endScore,
          ]
            .map(cell)
            .join(','),
        );
      });
    }
  }
  return rows.join('\r\n') + '\r\n';
}
