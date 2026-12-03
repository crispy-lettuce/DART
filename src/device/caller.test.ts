import { describe, expect, test } from 'vitest';
import { numberWords, requireCall, visitCall } from './caller';

describe('score caller', () => {
  test('numbers in British English', () => {
    expect(numberWords(0)).toBe('zero');
    expect(numberWords(7)).toBe('seven');
    expect(numberWords(32)).toBe('thirty-two');
    expect(numberWords(60)).toBe('sixty');
    expect(numberWords(100)).toBe('one hundred');
    expect(numberWords(180)).toBe('one hundred and eighty');
    expect(numberWords(501)).toBe('five hundred and one');
    expect(numberWords(1001)).toBe('one thousand and one');
    expect(numberWords(1170)).toBe('one thousand one hundred and seventy');
  });

  test('what is called for a visit', () => {
    expect(visitCall({ points: 180, bust: false, checkout: false }, false)).toBe('One hundred and eighty!');
    expect(visitCall({ points: 45, bust: false, checkout: false }, false)).toBe('Forty-five.');
    expect(visitCall({ points: 0, bust: false, checkout: false }, false)).toBe('No score.');
    expect(visitCall({ points: 0, bust: true, checkout: false }, false)).toBe('No score.');
    expect(visitCall({ points: 40, bust: false, checkout: true }, false)).toBe('Game shot!');
    expect(visitCall({ points: 40, bust: false, checkout: true }, true)).toBe('Game shot, and the match!');
  });

  test('"You require"', () => {
    expect(requireCall(32, null)).toBe('You require thirty-two.');
    expect(requireCall(170, 'Alex')).toBe('Alex, you require one hundred and seventy.');
  });
});
