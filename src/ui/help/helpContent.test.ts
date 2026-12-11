import { describe, expect, test } from 'vitest';
import { HOW_TO, QUICK_ANSWERS, splitLabels } from './helpContent';

describe('Help content', () => {
  test('every **button** in an answer is listed for the browser test, and nothing else is', () => {
    for (const h of HOW_TO) {
      const quoted = [...new Set(splitLabels(h.a).flatMap((p) => (p.label ? [p.text] : [])))];
      expect(quoted.sort(), h.q).toEqual([...new Set(h.labels.map((l) => l.text))].sort());
    }
  });

  test('quick answers are questions, each to its own place', () => {
    for (const a of QUICK_ANSWERS) expect(a.q).toMatch(/^How|^Where/);
    expect(new Set(QUICK_ANSWERS.map((a) => a.to)).size).toBe(QUICK_ANSWERS.length);
  });

  test('splitLabels', () => {
    expect(splitLabels('Tap **Play**, then **Start**.')).toEqual([
      { text: 'Tap ', label: false },
      { text: 'Play', label: true },
      { text: ', then ', label: false },
      { text: 'Start', label: true },
      { text: '.', label: false },
    ]);
  });
});
