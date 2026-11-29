/**
 * Hand-picked Double out routes that replace the automatic ranking, for well-known
 * finishes where the ranking picks a different (still legal) route from the usual
 * checkout charts. A player's preferred double still comes first.
 *
 * Everything else comes from the ranking in checkout.ts. docs/CHECKOUTS.md lists the
 * full table for review; add a line here for any route that looks wrong at the board.
 */
export const CHECKOUT_OVERRIDES: Readonly<Record<number, string>> = {
  136: 'T20 T20 D8',
  133: 'T20 T19 D8',
  127: 'T20 T17 D8',
  124: 'T20 T16 D8',
  121: 'T20 T11 D14', // the spec's own example
};
