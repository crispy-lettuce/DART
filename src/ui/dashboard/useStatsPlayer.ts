import { useSearchParams } from 'react-router';
import { useAccounts } from '../../data/accounts';
import { usePlayers } from '../../data/hooks';

/**
 * Whose statistics a Stats page shows: the player in the link (`?p=`), else the first person
 * signed in on this device, else the first saved player. `loading` until players are read.
 */
export function useStatsPlayer() {
  const [params, setParams] = useSearchParams();
  const players = usePlayers(true);
  const accounts = useAccounts();
  const loading = players === undefined || accounts === undefined;
  const known = new Set(players?.map((p) => p.id));
  const fromUrl = params.get('p');
  const signedIn = accounts?.find((a) => a.playerId !== null && known.has(a.playerId))?.playerId ?? '';
  const first = (players?.find((p) => !p.archived) ?? players?.[0])?.id ?? '';
  const playerId = fromUrl !== null && known.has(fromUrl) ? fromUrl : signedIn || first;
  /** Changes one or more parameters of the address, leaving the rest. A value of null removes it. */
  const update = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(changes)) {
      if (v === null) next.delete(k);
      else next.set(k, v);
    }
    setParams(next, { replace: true });
  };
  return { params, update, players: players ?? [], playerId, loading };
}
