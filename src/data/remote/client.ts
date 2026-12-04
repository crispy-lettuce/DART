import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from '../sync/config';
import { RemoteError } from '../sync/remote';

/** A person in a remote match: their player id on their own device, and their name. */
export interface RemotePerson {
  readonly id: string;
  readonly name: string;
}

/** What is being played: X01 or Cricket with its settings (participants come with the start event). */
export interface RemoteGameSetup {
  readonly type: 'x01' | 'cricket';
  readonly settings: unknown;
}

export type RemoteRole = 'host' | 'guest';
export type RemoteStatus = 'waiting' | 'playing' | 'closed';

export interface RemoteEvent {
  readonly seq: number;
  readonly author: RemoteRole;
  readonly event: unknown;
}

export interface RemoteMessage {
  readonly id: number;
  readonly author: RemoteRole;
  readonly kind: 'say' | 'undo-request' | 'undo-reject' | 'undo-allow';
  readonly text: string;
}

export interface RemotePull {
  readonly role: RemoteRole;
  readonly status: RemoteStatus;
  readonly round: number;
  readonly lastSeq: number;
  readonly host: RemotePerson;
  readonly guest: RemotePerson | null;
  readonly game: RemoteGameSetup;
  readonly events: readonly RemoteEvent[];
  readonly messages: readonly RemoteMessage[];
  /** Seconds since the other device was last heard from; null if it never has been. */
  readonly otherSeenAgo: number | null;
}

export interface RemoteJoin {
  readonly code: string;
  readonly host: RemotePerson;
  readonly guest: RemotePerson;
  readonly game: RemoteGameSetup;
  readonly status: RemoteStatus;
  readonly round: number;
}

/** The server side of remote play: the `remote_*` functions in the DART project (docs/REMOTE.md). */
export interface RemoteApi {
  create(key: string, host: RemotePerson, game: RemoteGameSetup): Promise<string>;
  join(code: string, key: string, guest: RemotePerson): Promise<RemoteJoin>;
  start(code: string, key: string): Promise<boolean>;
  append(
    code: string,
    key: string,
    round: number,
    seq: number,
    event: unknown,
  ): Promise<{ ok: boolean; round: number; lastSeq: number }>;
  pull(code: string, key: string, round: number, since: number, msgSince: number): Promise<RemotePull>;
  say(code: string, key: string, kind: RemoteMessage['kind'], text: string): Promise<number>;
  rematch(code: string, key: string, round: number): Promise<{ round: number; started: boolean }>;
  close(code: string, key: string): Promise<boolean>;
}

/** A new secret for this device in one match: 64 hex characters. Only its hash is kept by the server. */
export function newRemoteKey(): string {
  const a = new Uint8Array(32);
  crypto.getRandomValues(a);
  return [...a].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** A match code as typed: upper case, without spaces or dashes; null if it can't be one. */
export function normaliseCode(text: string): string | null {
  const c = text.toUpperCase().replace(/[\s-]/g, '');
  return /^[A-HJ-NP-Z2-9]{6}$/.test(c) ? c : null;
}

/** A message for a server refusal that a person can act on. */
function explain(status: number, message: string): string {
  if (/no such match/.test(message)) return 'There is no match with that code. Check it and try again.';
  if (/match is full/.test(message)) return 'Someone else has already joined that match.';
  if (/your own match/.test(message)) return 'That is your own match: open it from the Remote tab.';
  if (/not in this match/.test(message)) return 'This device is not in that match.';
  return `The server refused the request (${status}): ${message}`;
}

async function call(fetchFn: typeof fetch, fn: string, body: unknown): Promise<unknown> {
  let res: Response;
  try {
    res = await fetchFn(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, {
      method: 'POST',
      headers: { apikey: SUPABASE_PUBLISHABLE_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15_000),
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
    throw new RemoteError(explain(res.status, msg), false, res.status);
  }
  return json;
}

interface PullJson {
  role: RemoteRole;
  status: RemoteStatus;
  round: number;
  last_seq: number;
  host: RemotePerson;
  guest: RemotePerson | null;
  game: RemoteGameSetup;
  events: RemoteEvent[];
  messages: RemoteMessage[];
  other_seen_ago: number | null;
}

export function createRemoteApi(fetchFn: typeof fetch = (...a) => fetch(...a)): RemoteApi {
  return {
    async create(key, host, game) {
      return (await call(fetchFn, 'remote_create', { p_key: key, p_host: host, p_game: game })) as string;
    },
    async join(code, key, guest) {
      return (await call(fetchFn, 'remote_join', { p_code: code, p_key: key, p_guest: guest })) as RemoteJoin;
    },
    async start(code, key) {
      return (await call(fetchFn, 'remote_start', { p_code: code, p_key: key })) as boolean;
    },
    async append(code, key, round, seq, event) {
      const r = (await call(fetchFn, 'remote_append', {
        p_code: code,
        p_key: key,
        p_round: round,
        p_seq: seq,
        p_event: event,
      })) as { ok: boolean; round: number; last_seq: number };
      return { ok: r.ok, round: r.round, lastSeq: r.last_seq };
    },
    async pull(code, key, round, since, msgSince) {
      const r = (await call(fetchFn, 'remote_pull', {
        p_code: code,
        p_key: key,
        p_round: round,
        p_since: since,
        p_msg_since: msgSince,
      })) as PullJson;
      return {
        role: r.role,
        status: r.status,
        round: r.round,
        lastSeq: r.last_seq,
        host: r.host,
        guest: r.guest,
        game: r.game,
        events: r.events,
        messages: r.messages,
        otherSeenAgo: r.other_seen_ago,
      };
    },
    async say(code, key, kind, text) {
      return (await call(fetchFn, 'remote_say', { p_code: code, p_key: key, p_kind: kind, p_text: text })) as number;
    },
    async rematch(code, key, round) {
      return (await call(fetchFn, 'remote_rematch', { p_code: code, p_key: key, p_round: round })) as {
        round: number;
        started: boolean;
      };
    },
    async close(code, key) {
      return (await call(fetchFn, 'remote_close', { p_code: code, p_key: key })) as boolean;
    },
  };
}
