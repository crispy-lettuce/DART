import {
  BULLSEYE,
  type Dart,
  type NumberSegment,
  OUTER_BULL,
  type PracticeState,
  type PracticeType,
  PRACTICE_NAMES,
  doubleValue,
  label as dartLabel,
} from '../../engine';

/** The practice games with a setup page. */
export type PracticeGameId = PracticeType | 'checkout121';

export const practiceTitle = (kind: PracticeGameId): string =>
  kind === 'checkout121' ? '121 Checkout' : PRACTICE_NAMES[kind];

/** The target as it is read out: "7", "D7", "Bull". */
export function aimShort(kind: PracticeType, aim: number | null): string {
  if (aim === null) return '–';
  if (aim === 25) return 'Bull';
  return kind === 'atc' ? String(aim) : `D${aim}`;
}

/** What has to be hit, in words: "Double 7", "Single 7", "Bull (50)". */
export function aimWords(state: PracticeState, aim: number): string {
  const bull = aim === 25;
  if (state.kind !== 'atc') return bull ? 'Bull (50)' : `Double ${aim}`;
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
}

/** The dart to outline on the pad for this target. */
export function suggestDart(state: PracticeState, aim: number): Dart {
  if (aim === 25) {
    const outer = state.kind === 'atc' && state.settings.ring !== 'doubles';
    return outer ? OUTER_BULL : BULLSEYE;
  }
  const n = aim as NumberSegment;
  if (state.kind !== 'atc') return { segment: n, multiplier: 2 };
  const ring = state.settings.ring;
  return { segment: n, multiplier: ring === 'doubles' ? 2 : ring === 'trebles' ? 3 : 1 };
}

/** The line under a dart in the visit slots. */
export function dartNote(state: PracticeState, d: { hit: boolean; aim: number; advance: number }): string {
  if (!d.hit) return '–';
  if (state.kind === 'bobs27') return `+${doubleValue(d.aim)}`;
  return d.advance > 1 ? `+${d.advance}` : '✓';
}

export const dartText = (d: Dart): string => (d.multiplier === 0 ? 'Miss' : dartLabel(d));

export interface HelpCard {
  title: string;
  text: string[];
}

export const PRACTICE_HELP: Record<PracticeGameId, { what: string; how: string; win: string }> = {
  checkout121: {
    what: 'Finish the target score with a double inside a dart limit. Finish it and the target goes up; fail and it drops back.',
    how: 'Each attempt has a set number of darts, in visits of three. A bust ends that visit, not the attempt: the score goes back to where the visit began. A finish in the safehouse limit or fewer darts makes that target your safehouse. After a failed attempt you drop back to your safehouse, or the start score.',
    win: 'The highest target finished wins, and more finishes break a tie. Alone, aim to beat your highest target next time.',
  },
  atc: {
    what: 'Hit every number from 1 to 20 in order, then the bull. You cannot skip a number.',
    how: 'Throw three darts a visit at the number shown. When you hit it, the next dart goes at the next number. Rings, hits needed and bonus moves are set up below.',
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
