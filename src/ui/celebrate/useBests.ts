import { useEffect, useState } from 'react';
import { db } from '../../data';
import { loadProfile } from '../../data/profile';
import { GUEST_PREFIX, type X01History, type X01State, isBotId, x01History } from '../../engine';

/**
 * Each player's best X01 figures from their finished matches, for the personal-best ribbons on the
 * leg splash. Loaded once when the match opens (and only with celebrations on); guests and DartBot
 * have no history. Null until loaded.
 */
export function useX01Bests(gameId: string, state: X01State, on: boolean): ReadonlyMap<string, X01History> | null {
  const ids = state.participants
    .filter((p) => p.members.length === 1)
    .map((p) => p.members[0]?.id ?? '')
    .filter((id) => id !== '' && !id.startsWith(GUEST_PREFIX) && !isBotId(id))
    .join(' ');
  const [bests, setBests] = useState<ReadonlyMap<string, X01History> | null>(null);

  useEffect(() => {
    if (!on) return;
    let live = true;
    void (async () => {
      const out = new Map<string, X01History>();
      for (const id of ids.split(' ').filter(Boolean)) {
        const profile = await loadProfile(db, id).catch(() => undefined);
        const games = (profile?.entries ?? []).flatMap((e) => (e.game.state.kind === 'x01' ? [e.game.state] : []));
        out.set(id, x01History(id, games));
      }
      if (live) setBests(out);
    })();
    return () => {
      live = false;
    };
  }, [gameId, ids, on]);

  return bests;
}
