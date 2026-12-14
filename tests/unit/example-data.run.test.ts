/**
 * Makes example data for two players, JoJo and Chris: finished X01 matches played through the real
 * engine and data layer, with realistic timestamps (pace per player, breaks between legs, a few long
 * pauses, and a scoresheet edit made after the match). It is a made-up sample, not real results.
 *
 * Run `npm run example:data`. It writes example-data/dart-example-jojo-chris.json, a normal DART
 * backup file (More → Your data → Import a backup file) and example-data/summary.md (leg and match times).
 * Skipped in the normal test run.
 */
import 'fake-indexeddb/auto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { type Dart, type Participant, type X01Settings, createRng, replayX01, type Rng } from '../../src/engine';
import type { GameRecord } from '../../src/data/db';
import { botThrow } from '../../src/engine/bot/sim';
import { chooseAim } from '../../src/engine/bot/aim';
import { sigmaForAverage } from '../../src/engine/bot/levels';
import { buildBackup } from '../../src/data/backup';
import { createDb } from '../../src/data/db';
import { commitEdit } from '../../src/data/edit';
import { appendInput, createGame, loadEvents } from '../../src/data/games';
import { addPlayer } from '../../src/data/players';
import { x01Log } from '../../src/data/rules';

let dbHolder: ReturnType<typeof createDb> | undefined;
const dbRef = () => dbHolder as ReturnType<typeof createDb>;
const on = process.env.EXAMPLE_DATA === '1';

const SEC = 1000;
const MIN = 60 * SEC;
const HOUR = 60 * MIN;

interface Style {
  /** Target three-dart average and finishing-double scatter. */
  average: number;
  /** Seconds between darts in a visit, and from the last dart to the next visit's first dart. */
  dart: [number, number];
  visit: [number, number];
}

const STYLES: Record<'Chris' | 'JoJo', Style> = {
  Chris: { average: 46, dart: [1.5, 3.5], visit: [6, 13] },
  JoJo: { average: 38, dart: [2, 5], visit: [9, 20] },
};

interface Plan {
  /** Days before the end of the sample. */
  daysAgo: number;
  hour: number;
  startScore: 301 | 501;
  legs: number;
  /** A long break part way through (minutes), if any. */
  pauseMin?: number;
  /** Fix a visit after the match, this long afterwards (minutes). */
  editAfterMin?: number;
}

const PLANS: Plan[] = [
  { daysAgo: 27, hour: 19, startScore: 501, legs: 3 },
  { daysAgo: 25, hour: 20, startScore: 501, legs: 3 },
  { daysAgo: 22, hour: 19, startScore: 301, legs: 5 },
  { daysAgo: 20, hour: 21, startScore: 501, legs: 3, pauseMin: 14 },
  { daysAgo: 17, hour: 19, startScore: 501, legs: 5 },
  { daysAgo: 15, hour: 20, startScore: 501, legs: 3, editAfterMin: 40 },
  { daysAgo: 12, hour: 19, startScore: 301, legs: 3 },
  { daysAgo: 10, hour: 20, startScore: 501, legs: 5 },
  { daysAgo: 8, hour: 18, startScore: 501, legs: 3, pauseMin: 190 },
  { daysAgo: 5, hour: 19, startScore: 501, legs: 5, editAfterMin: 3 },
  { daysAgo: 3, hour: 20, startScore: 301, legs: 3 },
  { daysAgo: 1, hour: 19, startScore: 501, legs: 5, pauseMin: 9 },
];

const CAP = 5 * MIN;
const clock = (ms: number) => {
  const s = Math.round(ms / SEC);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

const SUMMARY_HEAD = `# Example data: JoJo and Chris

Made-up matches, not real results. For each match: the match's wall-clock time (first dart to
last), its "playing time" (every gap between events capped at 5 minutes, so a break doesn't count),
and each leg's playing time with who won it. Legs are timed from original throws only, so a later
scoresheet edit doesn't stretch them.

| Date | Format | Winner | Wall clock | Playing time | Legs (playing time, winner) |
| --- | --- | --- | --- | --- | --- |
`;

async function summarise(g: GameRecord): Promise<string> {
  if (g.type !== 'x01') return '';
  const events = x01Log(await loadEvents(dbRef(), g.id));
  const at = new Map(events.map((e) => [e.seq, e.createdAt ?? 0]));
  const kind = new Map(events.map((e) => [e.seq, e.kind]));
  const state = replayX01(events).state;
  // Time of a visit's last original throw or Submit; undefined if it was only ever entered by a correction.
  const original = (seqs: readonly number[]) => {
    const own = seqs.filter((q) => kind.get(q) !== 'correction' && kind.get(q) !== 'truncate');
    return own.length === 0 ? undefined : Math.max(...own.map((q) => at.get(q) ?? 0));
  };
  const stamps: number[] = [];
  const legCells: string[] = [];
  // Leg 1 starts at the first throw, not when the match was set up.
  const firstThrow = events.find((e) => e.kind === 'dart' || e.kind === 'visit');
  let prevEnd = firstThrow?.createdAt ?? at.get(1) ?? 0;
  let matchActive = 0;
  for (const leg of state.legs) {
    const times = leg.visits.map((v) => original(v.seqs)).filter((x): x is number => x !== undefined);
    let active = 0;
    let last = prevEnd;
    for (const x of times) {
      active += Math.min(Math.max(x - last, 0), CAP);
      last = x;
    }
    prevEnd = last;
    matchActive += active;
    stamps.push(...times);
    const w = leg.winner === null ? '?' : (g.names[g.participants[leg.winner]?.id ?? ''] ?? '?');
    legCells.push(`${clock(active)} ${w}`);
  }
  const wall = Math.max(...stamps) - (firstThrow?.createdAt ?? Math.min(...stamps));
  const fmt = `${g.settings.startScore} bo${(g.settings.format.legs as { n: number }).n}`;
  const date = new Date(g.startedAt).toISOString().slice(0, 16).replace('T', ' ');
  return `| ${date} | ${fmt} | ${g.names[g.winner ?? ''] ?? '?'} | ${clock(wall)} | ${clock(matchActive)} | ${legCells.join(' · ')} |`;
}

const between = (rng: Rng, [lo, hi]: [number, number]) => (lo + rng.next() * (hi - lo)) * SEC;

describe.skipIf(!on)('example data for JoJo and Chris', () => {
  test('writes a backup file', async () => {
    const rng = createRng(20261214);
    const db = createDb('example-data');
    await db.open();
    dbHolder = db;

    const base = Date.UTC(2026, 11, 14, 0, 0, 0);
    const chris = await addPlayer(db, { name: 'Chris', preferredDouble: 16 }, base - 30 * 24 * HOUR);
    const jojo = await addPlayer(db, { name: 'JoJo', preferredDouble: 20 }, base - 30 * 24 * HOUR);
    const who = [chris, jojo] as const;
    const style = [STYLES.Chris, STYLES.JoJo] as const;
    const scatter = style.map((s) => {
      const sigma = sigmaForAverage(s.average);
      return { sigma, sigmaDouble: sigma * 1.25 };
    });
    const participants: Participant[] = who.map((p) => ({ id: p.id, members: [{ id: p.id }] }));
    const names = Object.fromEntries(who.map((p) => [p.id, p.name]));

    let edits = 0;
    for (const [n, plan] of PLANS.entries()) {
      const settings: X01Settings = {
        startScore: plan.startScore,
        startRule: 'straight',
        finishRule: 'double',
        format: { legs: { kind: 'bestOf', n: plan.legs } },
        firstStarter: { kind: 'chosen', index: n % 2 },
      };
      let t = base - plan.daysAgo * 24 * HOUR + plan.hour * HOUR + Math.floor(rng.next() * 20) * MIN;
      const game = await createGame(db, { settings, participants, names }, t);
      let pauseLeft = plan.pauseMin === undefined ? null : plan.pauseMin * MIN;
      let legsSeen = 0;

      for (let guard = 0; guard < 4000; guard++) {
        const state = replayX01(x01Log(await loadEvents(db, game.id))).state;
        if (state.status !== 'playing') break;
        const turn = state.turn;
        const pending = state.pending;
        if (pending && (pending.status !== 'open' || pending.darts.length === 3)) {
          t += 0.6 * SEC;
          const r = await appendInput(db, game.id, { kind: 'submit' }, Math.round(t));
          expect(r.ok).toBe(true);
          // Between legs: a pause to chalk up, reset and walk to the oche.
          if (r.ok && r.replay.state.kind === 'x01' && r.replay.state.legs.length > legsSeen) {
            legsSeen = r.replay.state.legs.length;
            t += between(rng, [20, 55]);
          }
          continue;
        }
        const thrown = pending?.darts.length ?? 0;
        if (thrown === 0) {
          t += between(rng, style[turn]?.visit ?? [8, 15]);
          // One long break around the middle of the match.
          if (pauseLeft !== null && legsSeen >= Math.floor(plan.legs / 2) && rng.next() < 0.1) {
            t += pauseLeft;
            pauseLeft = null;
          }
        } else {
          t += between(rng, style[turn]?.dart ?? [2, 4]);
        }
        const aim: Dart = chooseAim({
          left: pending?.remaining ?? state.remaining[turn] ?? plan.startScore,
          dartsLeft: 3 - thrown,
          opened: pending?.opened ?? state.opened[turn] ?? true,
          startRule: 'straight',
          finishRule: 'double',
        });
        const dart = botThrow(aim, scatter[turn] ?? { sigma: 20, sigmaDouble: 25 }, rng);
        const r = await appendInput(db, game.id, { kind: 'dart', dart }, Math.round(t));
        expect(r.ok).toBe(true);
      }

      const finished = replayX01(x01Log(await loadEvents(db, game.id))).state;
      expect(finished.status).toBe('finished');

      // A fix made some time after the match: the same three darts in a different order (same total,
      // same result). The correction is stamped with the time of the edit, not of the throw.
      if (plan.editAfterMin !== undefined) {
        const visit = finished.legs[0]?.visits.find((v) => v.darts.length === 3 && !v.bust && !v.checkout);
        if (visit) {
          const darts = [...visit.darts].reverse().map((d) => d.dart);
          const editedAt = Math.round(t + plan.editAfterMin * MIN);
          const r = await commitEdit(db, game.id, visit, { darts }, false, editedAt);
          expect(r.ok).toBe(true);
          edits++;
        }
      }
    }

    const rows: string[] = [];
    const games = (await db.games.toArray()).sort((a, b) => a.startedAt - b.startedAt);
    for (const g of games) rows.push(await summarise(g));
    const backup = await buildBackup(db, 'example-data', base);
    mkdirSync('example-data', { recursive: true });
    writeFileSync('example-data/summary.md', SUMMARY_HEAD + rows.join('\n') + '\n');
    writeFileSync('example-data/dart-example-jojo-chris.json', JSON.stringify(backup, null, 2) + '\n');
    db.close();
    expect(backup.games).toHaveLength(PLANS.length);
    expect(edits).toBe(PLANS.filter((p) => p.editAfterMin !== undefined).length);
  }, 60_000);
});
