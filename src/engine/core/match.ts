import { type Participant, RULES_VERSION } from './events';

/**
 * The match layer: legs, sets, who starts, who throws next, teams, and the match
 * winner. It knows nothing about how a game is scored.
 */

export interface FormatRule {
  /** Best of N (N odd) or First to N. */
  readonly kind: 'bestOf' | 'firstTo';
  readonly n: number;
}

/** Legs only, or sets of legs. */
export type MatchFormat = { readonly legs: FormatRule } | { readonly sets: FormatRule; readonly legs: FormatRule };

export const MAX_PEOPLE = 5;
export const MAX_FORMAT_N = 99;

export function hasSets(f: MatchFormat): f is { sets: FormatRule; legs: FormatRule } {
  return 'sets' in f;
}

/**
 * Wins needed: Best of N → floor(N ÷ 2) + 1, First to N → N.
 * With 3 or more participants, Best of N can therefore run past N legs (P3).
 */
export function winsNeeded(rule: FormatRule): number {
  return rule.kind === 'bestOf' ? Math.floor(rule.n / 2) + 1 : rule.n;
}

export function validateFormatRule(rule: FormatRule, what: 'legs' | 'sets'): string[] {
  const errors: string[] = [];
  if (!Number.isInteger(rule.n) || rule.n < 1 || rule.n > MAX_FORMAT_N) {
    errors.push(`${what}: N must be a whole number from 1 to ${MAX_FORMAT_N}`);
  } else if (rule.kind === 'bestOf' && rule.n % 2 === 0) {
    errors.push(`${what}: Best of needs an odd number`);
  }
  return errors;
}

export function validateFormat(f: MatchFormat): string[] {
  return hasSets(f)
    ? [...validateFormatRule(f.sets, 'sets'), ...validateFormatRule(f.legs, 'legs')]
    : validateFormatRule(f.legs, 'legs');
}

export function validateParticipants(ps: readonly Participant[]): string[] {
  const errors: string[] = [];
  if (ps.length < 1) errors.push('At least one player is needed');
  const people = ps.reduce((n, p) => n + p.members.length, 0);
  if (people > MAX_PEOPLE) errors.push(`At most ${MAX_PEOPLE} people per game`);
  if (ps.some((p) => p.members.length === 0)) errors.push('Every team needs at least one player');
  const ids = ps.map((p) => p.id);
  if (new Set(ids).size !== ids.length) errors.push('Participant ids must be unique');
  const members = ps.flatMap((p) => p.members.map((m) => m.id));
  if (new Set(members).size !== members.length) errors.push('A player can only be in one team');
  return errors;
}

/**
 * Starter of a leg.
 * Rules 1 counted legs across the whole match and ignored set boundaries:
 * order[(first + legIndex) mod count].
 * From rules 2 the starter of the first leg of each set alternates by set, and legs alternate
 * within a set, as in standard set play: set starter = (first + set index) mod count, then
 * (set starter + leg index in the set) mod count. With legs only the two agree.
 */
export function legStarter(
  firstStarter: number,
  position: { readonly legIndex: number; readonly setNo: number; readonly legNo: number },
  count: number,
  rules = RULES_VERSION,
): number {
  if (rules < 2) return (firstStarter + position.legIndex) % count;
  return (firstStarter + (position.setNo - 1) + (position.legNo - 1)) % count;
}

/** Which member of a team throws its next visit. The counter never resets, even across legs (P6). */
export function nextThrower(p: Participant, visitsTaken: number): string {
  const m = p.members[visitsTaken % p.members.length];
  if (m === undefined) throw new Error(`Participant ${p.id} has no members`);
  return m.id;
}

/** Score of a match in progress. */
export interface MatchScore {
  /** Sets won by each participant (all zero for a legs-only match). */
  readonly sets: readonly number[];
  /** Legs won by each participant in the current set (or the match, for legs only). */
  readonly legs: readonly number[];
  /** Legs played so far across the whole match; the index of the current leg. */
  readonly legIndex: number;
  /** 1-based set number of the current leg (always 1 for legs only). */
  readonly setNo: number;
  /** 1-based leg number within the current set. */
  readonly legNo: number;
  readonly winner: number | null;
}

export function newMatchScore(count: number): MatchScore {
  const zeros = Array.from({ length: count }, () => 0);
  return { sets: zeros, legs: zeros, legIndex: 0, setNo: 1, legNo: 1, winner: null };
}

/** Records a leg win and moves on to the next leg, set, or the end of the match. */
export function recordLegWin(score: MatchScore, format: MatchFormat, winner: number): MatchScore {
  if (score.winner !== null) throw new Error('The match is already over');
  const legs = score.legs.map((n, i) => (i === winner ? n + 1 : n));
  const legsWon = legs[winner] ?? 0;
  const base = { legIndex: score.legIndex + 1 };
  if (!hasSets(format)) {
    const won = legsWon >= winsNeeded(format.legs);
    return { ...score, ...base, legs, legNo: score.legNo + 1, winner: won ? winner : null };
  }
  if (legsWon < winsNeeded(format.legs)) {
    return { ...score, ...base, legs, legNo: score.legNo + 1 };
  }
  const sets = score.sets.map((n, i) => (i === winner ? n + 1 : n));
  const won = (sets[winner] ?? 0) >= winsNeeded(format.sets);
  if (won) return { ...score, ...base, sets, legs, winner };
  return {
    ...score,
    ...base,
    sets,
    legs: legs.map(() => 0),
    setNo: score.setNo + 1,
    legNo: 1,
  };
}

/** "Best of 5 legs", "First to 3 sets · Best of 5 legs". */
export function describeFormat(f: MatchFormat): string {
  const one = (r: FormatRule, unit: string): string =>
    `${r.kind === 'bestOf' ? 'Best of' : 'First to'} ${r.n} ${unit}${r.n === 1 ? '' : 's'}`;
  return hasSets(f) ? `${one(f.sets, 'set')} · ${one(f.legs, 'leg')}` : one(f.legs, 'leg');
}
