/**
 * Hand-picked Double out routes that replace the automatic ranking with 3 darts in
 * hand, taken from published checkout charts. A player's preferred double still comes
 * first. docs/CHECKOUTS.md lists the full table, with each override marked.
 *
 * Sources, compared on 29 Nov 2026:
 * - Darts501 checkout chart: https://darts501.com/Check.html
 * - William Hill darts checkout table: https://news.williamhill.com/darts/checkout-table/
 *
 * Rule: where both charts give the same first route and our ranking gives another,
 * the charts' route is used. Both charts also avoid the bull on 101, 104, 107 and 110
 * when three darts are in hand (they throw three darts rather than finish on the bull
 * in two); there the charts differ on the route, so the one our ranking prefers is used.
 * With only two darts left, these scores fall back to the two-dart bull finish.
 */
export interface CheckoutOverride {
  readonly route: string;
  readonly source: 'both charts' | 'both charts avoid the bull' | 'one chart' | 'spec';
}

export const CHECKOUT_OVERRIDES: Readonly<Record<number, CheckoutOverride>> = {
  139: { route: 'T19 T14 D20', source: 'both charts' },
  136: { route: 'T20 T20 D8', source: 'both charts' },
  133: { route: 'T20 T19 D8', source: 'both charts' },
  130: { route: 'T20 T20 D5', source: 'both charts' },
  129: { route: 'T19 T16 D12', source: 'both charts' },
  128: { route: 'T18 T14 D16', source: 'both charts' },
  127: { route: 'T20 T17 D8', source: 'both charts' },
  126: { route: 'T19 T19 D6', source: 'both charts' },
  124: { route: 'T20 T16 D8', source: 'one chart' }, // Darts501; William Hill: T20 S14 BULL
  121: { route: 'T20 T11 D14', source: 'spec' }, // the spec's own example
  112: { route: 'T20 S12 D20', source: 'both charts' },
  110: { route: 'T20 S18 D16', source: 'both charts avoid the bull' },
  107: { route: 'T20 S15 D16', source: 'both charts avoid the bull' },
  104: { route: 'T18 S18 D16', source: 'both charts avoid the bull' },
  101: { route: 'T20 S9 D16', source: 'both charts avoid the bull' },
  99: { route: 'T19 S10 D16', source: 'both charts' },
  90: { route: 'T20 D15', source: 'both charts' },
  80: { route: 'T20 D10', source: 'both charts' },
  79: { route: 'T19 D11', source: 'both charts' },
  77: { route: 'T19 D10', source: 'both charts' },
  76: { route: 'T20 D8', source: 'both charts' },
  73: { route: 'T19 D8', source: 'both charts' },
  68: { route: 'T20 D4', source: 'both charts' },
  67: { route: 'T17 D8', source: 'both charts' },
  66: { route: 'T10 D18', source: 'both charts' },
  64: { route: 'T16 D8', source: 'both charts' },
};
