/**
 * docs/CHECKOUTS.md is generated from the engine so the review list can't drift from
 * the code. After changing the ranking or the override table, run:
 *   UPDATE_CHECKOUTS=1 npx vitest run tests/unit/checkout-table.test.ts
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { CHECKOUT_OVERRIDES } from '../../src/engine/x01/checkout-overrides';
import { bestCheckout, bogeyNumbers, routeLabel } from '../../src/engine/x01/checkout';

const file = new URL('../../docs/CHECKOUTS.md', import.meta.url);

function table(): string {
  const rows: string[] = [];
  for (let s = 170; s >= 2; s--) {
    const route = bestCheckout(s, 3, 'double');
    if (!route) continue;
    const ranked = bestCheckout(s, 3, 'double', { ignoreOverrides: true });
    const o = CHECKOUT_OVERRIDES[s];
    const source = o ? `${o.source} (ranking: ${routeLabel(ranked ?? [])})` : '';
    rows.push(`| ${s} | ${routeLabel(route)} | ${source} |`);
  }
  return [
    '# DART – Checkout suggestions (Double out)',
    '',
    'Generated from the engine by `tests/unit/checkout-table.test.ts`; do not edit by hand.',
    '',
    'This is what the scoreboard suggests with 3 darts in hand and no preferred double. Routes come from the',
    'ranking in `src/engine/x01/checkout.ts`, except rows with a note, which come from',
    '`src/engine/x01/checkout-overrides.ts`:',
    '',
    '- **both charts**: the Darts501 chart and the William Hill checkout table give this route first, and our ranking',
    '  gave another (shown in brackets).',
    '- **both charts avoid the bull**: both charts throw three darts here rather than finish on the bull in two; they',
    '  differ on the route, so the one our ranking prefers is used. With two darts left the bull finish is suggested.',
    '- **one chart**: kept from the first table; Darts501 agrees, William Hill differs.',
    "- **spec**: the spec's own example.",
    '',
    "A player's preferred double is used instead whenever it needs no extra dart. Master out and Straight out use",
    'the same ranking without overrides.',
    '',
    'Sources: [Darts501 checkout chart](https://darts501.com/Check.html) and',
    '[William Hill darts checkout table](https://news.williamhill.com/darts/checkout-table/), compared 29 Nov 2026.',
    'Of the 104 finishes from 60 to 170 that both charts cover, both agree with the ranking on 54. Where the two',
    'charts disagree with each other, the ranking is kept.',
    '',
    'Nothing here needs judging route by route. If a suggestion looks wrong at the board, note the score and what',
    'you would throw instead.',
    '',
    `No checkout (Double out): ${bogeyNumbers('double').join(', ')}.`,
    '',
    '| Left | Route | Note |',
    '| --- | --- | --- |',
    ...rows,
    '',
  ].join('\n');
}

test('docs/CHECKOUTS.md matches the engine', () => {
  const expected = table();
  if (process.env.UPDATE_CHECKOUTS) writeFileSync(file, expected);
  expect(readFileSync(file, 'utf8')).toBe(expected);
});
