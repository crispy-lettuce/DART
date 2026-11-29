import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from './config';

export type SyncKind = 'player' | 'game' | 'event';

export interface SyncItem {
  kind: SyncKind;
  key: string;
  data: unknown;
  /** The client's timestamp, for last-writer-wins. */
  ts: number;
}

export interface PulledItem extends SyncItem {
  seq: number;
}

export interface PullResult {
  exists: boolean;
  items: PulledItem[];
  maxSeq: number;
  more: boolean;
}

export interface Remote {
  push(key: string, items: SyncItem[]): Promise<{ accepted: number; conflicts: string[] }>;
  pull(key: string, since: number, limit?: number): Promise<PullResult>;
  remove(key: string): Promise<boolean>;
}

/** `offline` is true when the server could not be reached at all. */
export class RemoteError extends Error {
  constructor(
    message: string,
    readonly offline: boolean,
    readonly status?: number,
  ) {
    super(message);
    this.name = 'RemoteError';
  }
}

async function call(fetchFn: typeof fetch, fn: string, body: unknown): Promise<unknown> {
  let res: Response;
  try {
    res = await fetchFn(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, {
      method: 'POST',
      headers: { apikey: SUPABASE_PUBLISHABLE_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(20_000),
    });
  } catch (e) {
    throw new RemoteError(e instanceof Error ? e.message : 'Could not reach the backup server', true);
  }
  const text = await res.text();
  let json: unknown;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  if (!res.ok) {
    const msg = (json as { message?: string } | null)?.message ?? text.slice(0, 200);
    throw new RemoteError(`The backup server refused the request (${res.status}): ${msg}`, false, res.status);
  }
  return json;
}

export function createRemote(fetchFn: typeof fetch = (...a) => fetch(...a)): Remote {
  return {
    async push(key, items) {
      const r = (await call(fetchFn, 'sync_push', { p_key: key, p_items: items })) as {
        accepted: number;
        conflicts: string[];
      };
      return { accepted: r.accepted, conflicts: r.conflicts };
    },
    async pull(key, since, limit = 500) {
      const r = (await call(fetchFn, 'sync_pull', { p_key: key, p_since: since, p_limit: limit })) as {
        exists: boolean;
        items: PulledItem[];
        max_seq: number;
        more: boolean;
      };
      return { exists: r.exists, items: r.items, maxSeq: r.max_seq, more: r.more };
    },
    async remove(key) {
      return (await call(fetchFn, 'sync_delete', { p_key: key })) === true;
    },
  };
}
