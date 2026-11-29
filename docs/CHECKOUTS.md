# DART – Checkout suggestions (Double out)

Generated from the engine by `tests/unit/checkout-table.test.ts`; do not edit by hand.

This is what the scoreboard suggests with 3 darts in hand and no preferred double. Routes come from the
ranking in `src/engine/x01/checkout.ts`, except rows with a note, which come from
`src/engine/x01/checkout-overrides.ts`:

- **both charts**: the Darts501 chart and the William Hill checkout table give this route first, and our ranking
  gave another (shown in brackets).
- **both charts avoid the bull**: both charts throw three darts here rather than finish on the bull in two; they
  differ on the route, so the one our ranking prefers is used. With two darts left the bull finish is suggested.
- **one chart**: kept from the first table; Darts501 agrees, William Hill differs.
- **spec**: the spec's own example.

A player's preferred double is used instead whenever it needs no extra dart. Master out and Straight out use
the same ranking without overrides.

Sources: [Darts501 checkout chart](https://darts501.com/Check.html) and
[William Hill darts checkout table](https://news.williamhill.com/darts/checkout-table/), compared 29 Nov 2026.
Of the 104 finishes from 60 to 170 that both charts cover, both agree with the ranking on 54. Where the two
charts disagree with each other, the ranking is kept.

Nothing here needs judging route by route. If a suggestion looks wrong at the board, note the score and what
you would throw instead.

No checkout (Double out): 159, 162, 163, 165, 166, 168, 169.

| Left | Route | Note |
| --- | --- | --- |
| 170 | T20 T20 BULL |  |
| 167 | T20 T19 BULL |  |
| 164 | T20 T18 BULL |  |
| 161 | T20 T17 BULL |  |
| 160 | T20 T20 D20 |  |
| 158 | T20 T20 D19 |  |
| 157 | T20 T19 D20 |  |
| 156 | T20 T20 D18 |  |
| 155 | T20 T19 D19 |  |
| 154 | T20 T18 D20 |  |
| 153 | T20 T19 D18 |  |
| 152 | T20 T20 D16 |  |
| 151 | T20 T17 D20 |  |
| 150 | T20 T18 D18 |  |
| 149 | T20 T19 D16 |  |
| 148 | T20 T16 D20 |  |
| 147 | T20 T17 D18 |  |
| 146 | T20 T18 D16 |  |
| 145 | T20 T15 D20 |  |
| 144 | T20 T20 D12 |  |
| 143 | T20 T17 D16 |  |
| 142 | T20 T14 D20 |  |
| 141 | T20 T19 D12 |  |
| 140 | T20 T16 D16 |  |
| 139 | T19 T14 D20 | both charts (ranking: T20 T13 D20) |
| 138 | T20 T18 D12 |  |
| 137 | T20 T15 D16 |  |
| 136 | T20 T20 D8 | both charts (ranking: T20 T12 D20) |
| 135 | T20 T17 D12 |  |
| 134 | T20 T14 D16 |  |
| 133 | T20 T19 D8 | both charts (ranking: T20 T11 D20) |
| 132 | T20 T16 D12 |  |
| 131 | T20 T13 D16 |  |
| 130 | T20 T20 D5 | both charts (ranking: T20 T10 D20) |
| 129 | T19 T16 D12 | both charts (ranking: T20 T15 D12) |
| 128 | T18 T14 D16 | both charts (ranking: T20 T12 D16) |
| 127 | T20 T17 D8 | both charts (ranking: T20 T9 D20) |
| 126 | T19 T19 D6 | both charts (ranking: T20 T14 D12) |
| 125 | T20 T11 D16 |  |
| 124 | T20 T16 D8 | one chart (ranking: T20 T8 D20) |
| 123 | T20 T13 D12 |  |
| 122 | T20 T10 D16 |  |
| 121 | T20 T11 D14 | spec (ranking: T20 T7 D20) |
| 120 | T20 S20 D20 |  |
| 119 | T20 S19 D20 |  |
| 118 | T20 S18 D20 |  |
| 117 | T20 S17 D20 |  |
| 116 | T20 S16 D20 |  |
| 115 | T20 S15 D20 |  |
| 114 | T20 S14 D20 |  |
| 113 | T20 S13 D20 |  |
| 112 | T20 S12 D20 | both charts (ranking: T20 S20 D16) |
| 111 | T20 S19 D16 |  |
| 110 | T20 S18 D16 | both charts avoid the bull (ranking: T20 BULL) |
| 109 | T20 S17 D16 |  |
| 108 | T20 S16 D16 |  |
| 107 | T20 S15 D16 | both charts avoid the bull (ranking: T19 BULL) |
| 106 | T20 S14 D16 |  |
| 105 | T20 S13 D16 |  |
| 104 | T18 S18 D16 | both charts avoid the bull (ranking: T18 BULL) |
| 103 | T20 S11 D16 |  |
| 102 | T20 S10 D16 |  |
| 101 | T20 S9 D16 | both charts avoid the bull (ranking: T17 BULL) |
| 100 | T20 D20 |  |
| 99 | T19 S10 D16 | both charts (ranking: T20 S7 D16) |
| 98 | T20 D19 |  |
| 97 | T19 D20 |  |
| 96 | T20 D18 |  |
| 95 | T19 D19 |  |
| 94 | T18 D20 |  |
| 93 | T19 D18 |  |
| 92 | T20 D16 |  |
| 91 | T17 D20 |  |
| 90 | T20 D15 | both charts (ranking: T18 D18) |
| 89 | T19 D16 |  |
| 88 | T16 D20 |  |
| 87 | T17 D18 |  |
| 86 | T18 D16 |  |
| 85 | T15 D20 |  |
| 84 | T20 D12 |  |
| 83 | T17 D16 |  |
| 82 | T14 D20 |  |
| 81 | T19 D12 |  |
| 80 | T20 D10 | both charts (ranking: T16 D16) |
| 79 | T19 D11 | both charts (ranking: T13 D20) |
| 78 | T18 D12 |  |
| 77 | T19 D10 | both charts (ranking: T15 D16) |
| 76 | T20 D8 | both charts (ranking: T12 D20) |
| 75 | T17 D12 |  |
| 74 | T14 D16 |  |
| 73 | T19 D8 | both charts (ranking: T11 D20) |
| 72 | T16 D12 |  |
| 71 | T13 D16 |  |
| 70 | T10 D20 |  |
| 69 | T15 D12 |  |
| 68 | T20 D4 | both charts (ranking: T12 D16) |
| 67 | T17 D8 | both charts (ranking: T9 D20) |
| 66 | T10 D18 | both charts (ranking: T14 D12) |
| 65 | T11 D16 |  |
| 64 | T16 D8 | both charts (ranking: T8 D20) |
| 63 | T13 D12 |  |
| 62 | T10 D16 |  |
| 61 | T7 D20 |  |
| 60 | S20 D20 |  |
| 59 | S19 D20 |  |
| 58 | S18 D20 |  |
| 57 | S17 D20 |  |
| 56 | S16 D20 |  |
| 55 | S15 D20 |  |
| 54 | S14 D20 |  |
| 53 | S13 D20 |  |
| 52 | S20 D16 |  |
| 51 | S19 D16 |  |
| 50 | BULL |  |
| 49 | S17 D16 |  |
| 48 | S16 D16 |  |
| 47 | S15 D16 |  |
| 46 | S14 D16 |  |
| 45 | S13 D16 |  |
| 44 | S12 D16 |  |
| 43 | S11 D16 |  |
| 42 | S10 D16 |  |
| 41 | S9 D16 |  |
| 40 | D20 |  |
| 39 | S7 D16 |  |
| 38 | D19 |  |
| 37 | S5 D16 |  |
| 36 | D18 |  |
| 35 | S3 D16 |  |
| 34 | D17 |  |
| 33 | S1 D16 |  |
| 32 | D16 |  |
| 31 | S15 D8 |  |
| 30 | D15 |  |
| 29 | S13 D8 |  |
| 28 | D14 |  |
| 27 | S11 D8 |  |
| 26 | D13 |  |
| 25 | S9 D8 |  |
| 24 | D12 |  |
| 23 | S7 D8 |  |
| 22 | D11 |  |
| 21 | S5 D8 |  |
| 20 | D10 |  |
| 19 | S3 D8 |  |
| 18 | D9 |  |
| 17 | S1 D8 |  |
| 16 | D8 |  |
| 15 | S7 D4 |  |
| 14 | D7 |  |
| 13 | S5 D4 |  |
| 12 | D6 |  |
| 11 | S3 D4 |  |
| 10 | D5 |  |
| 9 | S1 D4 |  |
| 8 | D4 |  |
| 7 | S3 D2 |  |
| 6 | D3 |  |
| 5 | S1 D2 |  |
| 4 | D2 |  |
| 3 | S1 D1 |  |
| 2 | D1 |  |
