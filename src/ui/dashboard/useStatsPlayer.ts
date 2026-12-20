import { useSearchParams } from 'react-router';
import { useAccounts } from '../../data/accounts';
import { usePlayers } from '../../data/hooks';

/**
 * Whose statistics a Stats page shows: the player in the link (`?p=`), else the first person
 * signed in on this device, else the first saved player. `loading` until players are read.
 * With `maxOthers` above 0 it also reads the people to show alongside (`?c=`, comma separated):
 * saved players other than the first, without repeats, at most `maxOthers` of them.
 */
export function useStatsPlayer(maxOthers = 0) {
  const [params, setParams] = useSearchParams();
  // Archived players are hidden from every Stats page: they can't be picked, and a link to one falls back.
  const everyone = usePlayers(true);
  const players = everyone?.filter((p) => !p.archived);
  const archived = new Set(everyone?.filter((p) => p.archived).map((p) => p.id));
  const accounts = useAccounts();
  const loading = players === undefined || accounts === undefined;
  const known = new Set(players?.map((p) => p.id));
  const fromUrl = params.get('p');
  const signedIn = accounts?.find((a) => a.playerId !== null && known.has(a.playerId))?.playerId ?? '';
  const first = players?.[0]?.id ?? '';
  const playerId = fromUrl !== null && known.has(fromUrl) ? fromUrl : signedIn || first;
  const others = [
    ...new Set((params.get('c') ?? '').split(',').filter((id) => id !== '' && id !== playerId && known.has(id))),
  ].slice(0, maxOthers);
  /** Changes one or more parameters of the address, leaving the rest. A value of null removes it. */
  const update = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(changes)) {
      if (v === null) next.delete(k);
      else next.set(k, v);
    }
    setParams(next, { replace: true });
  };
  const setOthers = (ids: readonly string[]) => update({ c: ids.length > 0 ? ids.join(',') : null });
  return { params, update, players: players ?? [], archived, playerId, others, setOthers, loading };
}
