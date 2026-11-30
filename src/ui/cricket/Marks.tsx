/** Cricket marks as the usual chalkboard symbols: / for one, X for two, a circled X when closed. */
export function Marks({ n, size = 22 }: { n: number; size?: number }) {
  const label = n === 0 ? 'no marks' : n >= 3 ? 'closed' : `${n} mark${n === 1 ? '' : 's'}`;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      role="img"
      aria-label={label}
      fill="none"
      stroke="currentColor"
      strokeWidth="2.6"
      strokeLinecap="square"
    >
      {n >= 1 && <path d="M6 18 18 6" />}
      {n >= 2 && <path d="M6 6l12 12" />}
      {n >= 3 && <circle cx="12" cy="12" r="10" strokeWidth="2.2" />}
    </svg>
  );
}

/** "20", or "Bull" for 25. */
export const targetLabel = (t: number): string => (t === 25 ? 'Bull' : String(t));
