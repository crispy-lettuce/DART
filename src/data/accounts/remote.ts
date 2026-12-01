import type { PlayerRecord } from '../db';
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from '../sync/config';
import { type PullResult, type PulledItem, RemoteError, type SyncItem } from '../sync/remote';

/** The server side of an account: a person's own copy of their players, matches and events. */
export interface AccountRemote {
  push(token: string, items: SyncItem[]): Promise<{ accepted: number; conflicts: string[] }>;
  pull(token: string, since: number, limit?: number): Promise<Pick<PullResult, 'items' | 'maxSeq' | 'more'>>;
  /** Deletes the account and everything stored under it. */
  deleteAccount(token: string): Promise<void>;
  /** Everyone with an account, and the player each is linked to. */
  members(token: string): Promise<{ userId: string; player: PlayerRecord | null; email: string | null }[]>;
  /** Reads another member's account (every member can read every account). */
  pullFor(
    token: string,
    owner: string,
    since: number,
    limit?: number,
  ): Promise<Pick<PullResult, 'items' | 'maxSeq' | 'more'>>;
  /** Saves items (a match they played, or their player) to another member's account. */
  pushFor(token: string, owner: string, items: SyncItem[]): Promise<{ accepted: number; conflicts: string[] }>;
}

async function call(fetchFn: typeof fetch, token: string, fn: string, body: unknown): Promise<unknown> {
  let res: Response;
  try {
    res = await fetchFn(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, {
      method: 'POST',
      headers: {
        apikey: SUPABASE_PUBLISHABLE_KEY,
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(20_000),
    });
  } catch (e) {
    throw new RemoteError(e instanceof Error ? e.message : 'Could not reach the server', true);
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
    throw new RemoteError(`The server refused the request (${res.status}): ${msg}`, false, res.status);
  }
  return json;
}

export function createAccountRemote(fetchFn: typeof fetch = (...a) => fetch(...a)): AccountRemote {
  return {
    async push(token, items) {
      const r = (await call(fetchFn, token, 'acct_push', { p_items: items })) as {
        accepted: number;
        conflicts: string[];
      };
      return { accepted: r.accepted, conflicts: r.conflicts };
    },
    async pull(token, since, limit = 500) {
      const r = (await call(fetchFn, token, 'acct_pull', { p_since: since, p_limit: limit })) as {
        items: PulledItem[];
        max_seq: number;
        more: boolean;
      };
      return { items: r.items, maxSeq: r.max_seq, more: r.more };
    },
    async deleteAccount(token) {
      await call(fetchFn, token, 'acct_delete_account', {});
    },
    async members(token) {
      const r = (await call(fetchFn, token, 'acct_members', {})) as {
        user_id: string;
        player: PlayerRecord | null;
        email: string | null;
      }[];
      return r.map((m) => ({ userId: m.user_id, player: m.player ?? null, email: m.email ?? null }));
    },
    async pullFor(token, owner, since, limit = 500) {
      const r = (await call(fetchFn, token, 'acct_pull_for', { p_owner: owner, p_since: since, p_limit: limit })) as {
        items: PulledItem[];
        max_seq: number;
        more: boolean;
      };
      return { items: r.items, maxSeq: r.max_seq, more: r.more };
    },
    async pushFor(token, owner, items) {
      const r = (await call(fetchFn, token, 'acct_push_for', { p_owner: owner, p_items: items })) as {
        accepted: number;
        conflicts: string[];
      };
      return { accepted: r.accepted, conflicts: r.conflicts };
    },
  };
}
