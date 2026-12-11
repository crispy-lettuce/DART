/**
 * Help → How to and Quick answers. Every button an answer names is written **like this**, exactly as it
 * reads, and listed in `labels` with where it lives, so tests/e2e/help.spec.ts can check it still exists.
 * `at` is an address, or "game" (an X01 game with one visit), or "report" (that game's match report).
 */
export type Where = string;
export type HowTo = { q: string; a: string; labels: { text: string; at: Where }[] };

export const HOW_TO: readonly HowTo[] = [
  {
    q: 'Start a match',
    a: 'Tap **Play**, add everyone with **+ Add player or guest**, choose the game and its rules, then tap **Start**. The button names the format, such as “Start · First to 3 legs”.',
    labels: [
      { text: 'Play', at: '#/' },
      { text: '+ Add player or guest', at: '#/play' },
      { text: 'Start', at: '#/play' },
    ],
  },
  {
    q: 'Fix a wrong score',
    a: 'During a game, **Undo** takes back the last dart or visit. For an older visit, open the match from **Stats** → **Matches** and tap **Edit** beside the visit: the scores after it are worked out again.',
    labels: [
      { text: 'Undo', at: 'game' },
      { text: 'Stats', at: '#/' },
      { text: 'Matches', at: '#/stats' },
      { text: 'Edit', at: 'report' },
    ],
  },
  {
    q: 'Play someone at their own board',
    a: 'One of you opens **Remote**, taps **Set up a match** and adds only themselves, then sends the code. The other types it under Match code on **Remote** and taps **Join**.',
    labels: [
      { text: 'Remote', at: '#/' },
      { text: 'Set up a match', at: '#/remote' },
      { text: 'Join', at: '#/remote' },
    ],
  },
  {
    q: 'Keep your matches safe',
    a: 'In More → Data, **Turn on automatic backup** keeps a copy online, tied to a code only you hold. A backup file is the other way: **Import a backup file** puts one back. **Download every visit (CSV)** is for a spreadsheet.',
    labels: [
      { text: 'Turn on automatic backup', at: '#/more/data' },
      { text: 'Import a backup file', at: '#/more/data' },
      { text: 'Download every visit (CSV)', at: '#/more/data' },
    ],
  },
  {
    q: 'Add or rename a player',
    a: 'In More → Players, tap **+ Add player**. Tap a name to rename them or set the double they like to finish on.',
    labels: [{ text: '+ Add player', at: '#/more/players' }],
  },
  {
    q: 'Read the board more easily',
    a: 'In More → Display, **Night** is gentler in a dim room and **Large text and high contrast** makes everything bigger. **Left-handed** moves Submit to the left of the keypad.',
    labels: [
      { text: 'Night', at: '#/more/display' },
      { text: 'Large text and high contrast', at: '#/more/display' },
      { text: 'Left-handed', at: '#/more/display' },
    ],
  },
  {
    q: 'Hear the scores called',
    a: 'In More → Game, turn on **Score caller**, then **Test the caller** to hear the voice. It calls X01 visits and “Game shot”.',
    labels: [
      { text: 'Score caller', at: '#/more/game' },
      { text: 'Test the caller', at: '#/more/game' },
    ],
  },
];

/** Numbered links into the app; `lands` is a heading or label the page shows, for the test. */
export type QuickAnswer = { q: string; to: string; lands: string };

export const QUICK_ANSWERS: readonly QuickAnswer[] = [
  { q: 'How do I play someone at their own board?', to: '/remote', lands: 'Join a match' },
  { q: 'Where are my old matches?', to: '/stats/matches', lands: 'Stats' },
  { q: 'How do I back up my matches?', to: '/more/data', lands: 'Backup' },
  { q: 'How do I turn on the score caller?', to: '/more/game', lands: 'Scoring' },
  { q: 'How do I make the text bigger?', to: '/more/display', lands: 'Input and display' },
  { q: 'How do I compare two players?', to: '/stats/compare', lands: 'Compare players' },
];

/** Splits "Tap **Play** now" into plain words and button names. */
export function splitLabels(text: string): { text: string; label: boolean }[] {
  return text
    .split(/\*\*(.+?)\*\*/)
    .map((t, i) => ({ text: t, label: i % 2 === 1 }))
    .filter((p) => p.text !== '');
}
