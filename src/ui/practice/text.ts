import {
  ANY_DOUBLE,
  ANY_TREBLE,
  BULLSEYE,
  type Dart,
  type NumberSegment,
  OUTER_BULL,
  type PracticeState,
  type PracticeType,
  PRACTICE_NAMES,
  type PracticeDart,
  hitPoints,
  isRoundsGame,
  label as dartLabel,
} from '../../engine';

/** The practice games with a setup page. */
export type PracticeGameId = PracticeType | 'checkout121' | 'score' | 'randomcheckout';

export const practiceTitle = (kind: PracticeGameId): string =>
  kind === 'checkout121'
    ? '121 Checkout'
    : kind === 'score'
      ? 'Score training'
      : kind === 'randomcheckout'
        ? 'Random Checkout'
        : PRACTICE_NAMES[kind];

/** The target as it is read out: "7", "D7", "Bull", "Any D". */
export function aimShort(kind: PracticeType, aim: number | null): string {
  if (aim === null) return '–';
  if (aim === ANY_DOUBLE) return 'Any D';
  if (aim === ANY_TREBLE) return 'Any T';
  if (aim === 25) return 'Bull';
  return kind === 'atc' || kind === 'singles' || kind === 'shanghai' || kind === 'halveit' ? String(aim) : `D${aim}`;
}

/** What has to be hit, in words: "Double 7", "Single 7", "Bull (50)". */
export function aimWords(state: PracticeState, aim: number): string {
  const bull = aim === 25;
  switch (state.kind) {
    case 'singles':
    case 'shanghai':
      return bull ? 'Bull (25 or 50)' : `Number ${aim}`;
    case 'halveit':
      if (aim === ANY_DOUBLE) return 'Any double';
      if (aim === ANY_TREBLE) return 'Any treble';
      return bull ? 'Bull (25 or 50)' : `Number ${aim}`;
    case 'atc':
      switch (state.settings.ring) {
        case 'singles':
          return bull ? 'Outer bull (25)' : `Single ${aim}`;
        case 'doubles':
          return bull ? 'Bull (50)' : `Double ${aim}`;
        case 'trebles':
          return bull ? 'Bull (either)' : `Treble ${aim}`;
        case 'any':
          return bull ? 'Bull (25 or 50)' : `Any ${aim}`;
      }
    // falls through: unreachable (the ring switch returns)
    default:
      return bull ? 'Bull (50)' : `Double ${aim}`;
  }
}

/** How the target scores, for the line under the big target. Null where there is nothing to add. */
export function scoringNote(state: PracticeState, aim: number): string | null {
  switch (state.kind) {
    case 'bobs27': {
      const v = hitPoints('bobs27', aim, { segment: aim as NumberSegment, multiplier: 2 });
      return `+${v} a hit · −${v} for none`;
    }
    case 'singles':
      return 'Single 1 · double 2 · treble 3';
    case 'shanghai':
      return state.settings.shanghaiWins ? 'Score its value · S + D + T wins' : 'Score its value';
    case 'halveit':
      return 'Score what you hit · none halves';
    default:
      return null;
  }
}

/** The dart to outline on the pad for this target, if one stands out. */
export function suggestDart(state: PracticeState, aim: number): Dart | null {
  if (aim === ANY_DOUBLE || aim === ANY_TREBLE) return null;
  if (aim === 25) {
    const outer =
      state.kind !== 'bobs27' &&
      state.kind !== 'doubles' &&
      !(state.kind === 'atc' && state.settings.ring === 'doubles');
    return outer ? OUTER_BULL : BULLSEYE;
  }
  const n = aim as NumberSegment;
  if (state.kind === 'bobs27' || state.kind === 'doubles') return { segment: n, multiplier: 2 };
  if (state.kind === 'atc') {
    const ring = state.settings.ring;
    return { segment: n, multiplier: ring === 'doubles' ? 2 : ring === 'trebles' ? 3 : 1 };
  }
  return { segment: n, multiplier: 1 };
}

/** The line under a dart in the visit slots. */
export function dartNote(state: PracticeState, d: PracticeDart): string {
  if (!d.hit) return '–';
  if (isRoundsGame(state.kind)) return `+${hitPoints(state.kind, d.aim, d.dart)}`;
  return d.advance > 1 ? `+${d.advance}` : '✓';
}

export const dartText = (d: Dart): string => (d.multiplier === 0 ? 'Miss' : dartLabel(d));

export interface HelpCard {
  title: string;
  text: string[];
}

export const PRACTICE_HELP: Record<PracticeGameId, { what: string; how: string; win: string }> = {
  randomcheckout: {
    what: 'The app deals you a finish from a score bracket. Take it with a double inside the dart limit.',
    how: "Each attempt deals a random score from the next bracket, and only scores that can be finished in the dart limit are dealt (no bogey numbers with 3 darts). A bust ends that visit, not the attempt. In points mode a finish earns the bracket's points. In race mode a finish moves you to the next bracket, and a miss tries the same bracket again.",
    win: "Points mode: the most points after everyone's attempts. Race mode: the first to finish a score in the last bracket, once the round is completed. Two finishing in the same round draw.",
  },
  score: {
    what: 'Type in the total of each visit, for a set number of visits, and watch your average.',
    how: 'Throw three darts at the target you chose (20, 19 or anywhere), add them up and type the total on the keypad. The target is only a label: the app scores what you type. Totals that three darts cannot make are refused.',
    win: 'The highest total after everyone has had the same number of visits wins. Equal totals are a draw. Alone, aim to beat your average next time.',
  },
  checkout121: {
    what: 'Finish the target score with a double inside a dart limit. Finish it and the target goes up; fail and it drops back.',
    how: "Each attempt has a set number of darts, in visits of three. A bust ends that visit, not the attempt: the score goes back to where the visit began. A finish in the safehouse limit or fewer darts makes that target your safehouse. After a failed attempt you drop back to your safehouse, or the start score (not just one lower). With 3 darts, targets that three darts can't finish (159, 162, 163, 165, 166, 168, 169) are skipped.",
    win: 'The highest target finished wins, and more finishes break a tie. Alone, aim to beat your highest target next time.',
  },
  singles: {
    what: 'Three darts at each number from 1 to 20, then the bull, scoring the multiplier of every dart that hits.',
    how: 'Throw three darts a visit at the number shown. A single scores 1, a double 2 and a treble 3, whatever the number. The outer bull scores 1 and the bull 2. Darts at other numbers score nothing.',
    win: 'The highest total after the last number wins. Equal totals are a draw. A perfect game is 186.',
  },
  shanghai: {
    what: "Round by round, score only on the round's number: round 1 is 1, round 2 is 2, and so on.",
    how: "Throw three darts a visit at the round's number. A dart scores the number times its ring, so a treble 5 in round 5 is 15. A single, a double and a treble of the number in one visit is a Shanghai.",
    win: 'A Shanghai wins outright (if that is switched on). Otherwise the highest total after the last round wins, and equal totals are a draw.',
  },
  halveit: {
    what: 'A list of targets, one round each. Score what you hit on the target, but hit nothing and your total is halved.',
    how: 'Throw three darts a visit at the target shown. Numbers score the darts that hit them. Any double and any treble score the value of the ring hit, and either bull counts in the bull round. Three darts with no hit halve your total, rounding down.',
    win: 'The highest total after the last target wins. Equal totals are a draw.',
  },
  atc: {
    what: 'Hit every number from 1 to 20 in order, then the bull. You cannot skip a number.',
    how: 'Throw three darts a visit at the number shown. When you hit it, the next dart goes at the next number. Rings, hits needed and bonus moves are set up below. With the bull on, a bonus move can take you as far as the bull but you still have to hit it to finish.',
    win: 'The first to finish. When someone finishes, everyone else completes that round, and the fewest darts wins. Equal darts is a draw.',
  },
  doubles: {
    what: 'Work through the doubles you choose, one at a time, until you hit each one.',
    how: 'Throw three darts a visit at the double shown. Hit it and the rest of the visit goes at the next double. Only the double counts: not the single, the treble or the outer bull.',
    win: 'The first to finish. Everyone else completes that round, and the fewest darts wins. Equal darts is a draw. Alone, aim for a lower total next time.',
  },
  bobs27: {
    what: 'Start on 27 and throw three darts at each double, D1 up to D20 and then the bull.',
    how: 'Each double you hit adds its value (D1 is 2, D20 is 40, the bull is 50). Miss with all three darts and its value comes off. Your visit is always three darts at the same double.',
    win: 'The highest total after the bull wins. In the standard game you are out if your total goes below zero. A perfect game scores 1,437.',
  },
};

export function helpCard(kind: PracticeGameId): HelpCard {
  const h = PRACTICE_HELP[kind];
  return {
    title: practiceTitle(kind),
    text: [`What is it: ${h.what}`, `How to play: ${h.how}`, `How to win: ${h.win}`],
  };
}
