import { useEffect, useRef } from 'react';
import { useSetting } from '../../data/hooks';
import { type X01State, maxFinish, minDartsToFinish } from '../../engine';
import { requireCall, say, visitCall } from '../../device/caller';

/**
 * The score caller for an X01 match: after each visit (anyone's, a bot's too) it calls the score,
 * "Game shot" at a finish, and "You require …" when the next player is on a finish. Nothing already
 * on the scoresheet when the screen opens is called, and an undo is never called.
 */
export function useCaller(state: X01State, names: readonly string[]): void {
  const [on] = useSetting('caller');
  const [require] = useSetting('callRequire');
  const [voice] = useSetting('callerVoice');
  const seen = useRef<number | null>(null);
  const count = state.legs.reduce((n, l) => n + l.visits.length, 0);

  useEffect(() => {
    const before = seen.current;
    seen.current = count;
    if (!on || before === null || count <= before) return;
    const last = state.legs.flatMap((l) => l.visits).at(-1);
    if (!last) return;
    const lines = [visitCall(last, state.status === 'finished')];
    const rule = state.settings.finishRule;
    const left = state.remaining[state.turn] ?? 0;
    const opened = state.opened[state.turn] ?? false;
    if (require && state.status === 'playing' && state.pending === null && opened && left <= maxFinish(rule)) {
      if (minDartsToFinish(left, rule) !== null)
        lines.push(requireCall(left, names.length > 1 ? (names[state.turn] ?? null) : null));
    }
    say(lines, voice);
    // Only a new visit is called; the rest of the state is read as it is then.
  }, [count]);
}
