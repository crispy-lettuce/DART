import { GAME_LABELS, type GameKey } from '../../engine';

/** The game families the spec's dashboard tabs are named after. */
const FAMILIES: { label: string; games: readonly GameKey[] }[] = [
  { label: 'X01', games: ['x01'] },
  { label: 'Cricket', games: ['cricket', 'tactics'] },
  {
    label: 'Practice',
    games: ['atc', 'doubles', 'bobs27', 'singles', 'shanghai', 'halveit', 'checkout121', 'randomcheckout', 'score'],
  },
  { label: 'Party', games: ['killer'] },
];

/** `<option>`s for the games given, grouped as X01, Cricket, Practice and Party. */
export function GameOptions({ games }: { games: readonly GameKey[] }) {
  return (
    <>
      {FAMILIES.map((f) => {
        const here = f.games.filter((g) => games.includes(g));
        if (here.length === 0) return null;
        return (
          <optgroup key={f.label} label={f.label}>
            {here.map((k) => (
              <option key={k} value={k}>
                {GAME_LABELS[k]}
              </option>
            ))}
          </optgroup>
        );
      })}
    </>
  );
}
