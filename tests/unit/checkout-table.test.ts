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
    const source = s in CHECKOUT_OVERRIDES ? `override (ranking: ${routeLabel(ranked ?? [])})` : '';
    rows.push(`| ${s} | ${routeLabel(route)} | ${source} |`);
  }
  return [
    '# DART – Checkout suggestions (Double out)',
    '',
    'Generated from the engine by `tests/unit/checkout-table.test.ts`; do not edit by hand.',
    '',
    'This is what the scoreboard suggests with 3 darts in hand and no preferred double. Routes come from the',
    'ranking in `src/engine/x01/checkout.ts`, except the rows marked "override", which come from',
    "`src/engine/x01/checkout-overrides.ts`. A player's preferred double is used instead whenever it needs no",
    'extra dart. Master out and Straight out use the same ranking without overrides.',
    '',
    '**To review:** mark any route you would never throw, and what you would throw instead.',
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
