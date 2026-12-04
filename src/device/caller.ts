/**
 * The score caller: speaks a visit's score and "You require …" with the phone's own voices
 * (Web Speech API). Silently does nothing where speech isn't available.
 */

const ONES = [
  'zero',
  'one',
  'two',
  'three',
  'four',
  'five',
  'six',
  'seven',
  'eight',
  'nine',
  'ten',
  'eleven',
  'twelve',
  'thirteen',
  'fourteen',
  'fifteen',
  'sixteen',
  'seventeen',
  'eighteen',
  'nineteen',
];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];

/** A whole number from 0 to 9999 in British English words: 180 → "one hundred and eighty". */
export function numberWords(n: number): string {
  if (!Number.isInteger(n) || n < 0 || n > 9999) return String(n);
  if (n < 20) return ONES[n] as string;
  if (n < 100) return `${TENS[Math.floor(n / 10)]}${n % 10 ? `-${ONES[n % 10]}` : ''}`;
  if (n < 1000) {
    const rest = n % 100;
    return `${ONES[Math.floor(n / 100)]} hundred${rest ? ` and ${numberWords(rest)}` : ''}`;
  }
  const rest = n % 1000;
  return `${ONES[Math.floor(n / 1000)]} thousand${rest ? (rest < 100 ? ' and ' : ' ') + numberWords(rest) : ''}`;
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** What the caller says for a visit: its score, "No score" for nothing or a bust, "Game shot" for a finish. */
export function visitCall(v: { points: number; bust: boolean; checkout: boolean }, matchOver: boolean): string {
  if (v.checkout) return matchOver ? 'Game shot, and the match!' : 'Game shot!';
  if (v.bust || v.points === 0) return 'No score.';
  return `${cap(numberWords(v.points))}${v.points >= 100 ? '!' : '.'}`;
}

/** "Alex, you require thirty-two." (no name when there is only one player). */
export function requireCall(left: number, name: string | null): string {
  return `${name ? `${name}, you` : 'You'} require ${numberWords(left)}.`;
}

export const speechAvailable = (): boolean => typeof window !== 'undefined' && 'speechSynthesis' in window;

/** The phone's voices, British English first. Can be empty until the browser has loaded them. */
export function voices(): SpeechSynthesisVoice[] {
  if (!speechAvailable()) return [];
  const all = window.speechSynthesis.getVoices();
  const rank = (v: SpeechSynthesisVoice) => (v.lang === 'en-GB' ? 0 : v.lang.startsWith('en') ? 1 : 2);
  return [...all].sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
}

/** Says the lines in order, replacing anything still being said. */
export function say(lines: readonly string[], voiceName: string): void {
  if (!speechAvailable() || lines.length === 0) return;
  const synth = window.speechSynthesis;
  synth.cancel();
  const list = voices();
  const voice = list.find((v) => v.name === voiceName) ?? list.find((v) => v.lang === 'en-GB') ?? null;
  for (const line of lines) {
    const u = new SpeechSynthesisUtterance(line);
    if (voice) {
      u.voice = voice;
      u.lang = voice.lang;
    } else u.lang = 'en-GB';
    u.rate = 1;
    synth.speak(u);
  }
}
