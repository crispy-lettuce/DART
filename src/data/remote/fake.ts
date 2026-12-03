import type { RemoteEvent, RemoteGameSetup, RemoteMessage, RemotePerson, RemoteRole, RemoteStatus } from './client';

interface Match {
  code: string;
  hostKey: string;
  guestKey: string | null;
  host: RemotePerson;
  guest: RemotePerson | null;
  game: RemoteGameSetup;
  status: RemoteStatus;
  round: number;
  lastSeq: number;
  events: Map<number, RemoteEvent[]>;
  messages: RemoteMessage[];
  seen: Record<RemoteRole, number>;
}

interface Reply {
  status: number;
  body: unknown;
}

/**
 * An in-memory stand-in for the remote-play functions, with the same rules as the SQL in
 * supabase/migrations/…_remote_play.sql. `handle` is the HTTP surface, so the real client (and
 * browser tests, through a route) run against it unchanged.
 */
export class FakeRemoteServer {
  readonly matches = new Map<string, Match>();
  online = true;
  calls: string[] = [];
  private nextCode = 0;
  private nextMessage = 0;
  /** The clock, in ms; tests can move it to make a device look offline. */
  now = () => Date.now();

  private error(status: number, message: string): Reply {
    return { status, body: { message } };
  }

  private role(code: string, key: string): { m: Match; role: RemoteRole } | Reply {
    const m = this.matches.get(String(code).toUpperCase());
    if (!m) return this.error(404, 'no such match');
    const role: RemoteRole | null = m.hostKey === key ? 'host' : m.guestKey === key ? 'guest' : null;
    if (!role) return this.error(403, 'not in this match');
    m.seen[role] = this.now();
    return { m, role };
  }

  handle(fn: string, b: Record<string, unknown>): Reply {
    this.calls.push(fn);
    const s = (k: string) => b[k] as string;
    const n = (k: string) => Number(b[k]);
    switch (fn) {
      case 'remote_create': {
        const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
        let x = ++this.nextCode;
        let code = '';
        for (let i = 0; i < 6; i++) {
          code = A[x % 32] + code;
          x = Math.floor(x / 32);
        }
        this.matches.set(code, {
          code,
          hostKey: s('p_key'),
          guestKey: null,
          host: b.p_host as RemotePerson,
          guest: null,
          game: b.p_game as RemoteGameSetup,
          status: 'waiting',
          round: 1,
          lastSeq: 0,
          events: new Map(),
          messages: [],
          seen: { host: this.now(), guest: 0 },
        });
        return { status: 200, body: code };
      }
      case 'remote_join': {
        const m = this.matches.get(s('p_code').toUpperCase());
        if (!m || m.status === 'closed') return this.error(404, 'no such match');
        if (m.hostKey === s('p_key')) return this.error(400, 'that is your own match');
        if (m.guestKey === null) {
          m.guestKey = s('p_key');
          m.guest = b.p_guest as RemotePerson;
        } else if (m.guestKey !== s('p_key')) return this.error(403, 'match is full');
        m.seen.guest = this.now();
        return {
          status: 200,
          body: { code: m.code, host: m.host, guest: m.guest, game: m.game, status: m.status, round: m.round },
        };
      }
      case 'remote_start': {
        const r = this.role(s('p_code'), s('p_key'));
        if ('status' in r) return r;
        if (r.role !== 'host') return this.error(403, 'only the host can start');
        const ok = r.m.guestKey !== null && r.m.status === 'waiting';
        if (ok) r.m.status = 'playing';
        return { status: 200, body: ok };
      }
      case 'remote_append': {
        const r = this.role(s('p_code'), s('p_key'));
        if ('status' in r) return r;
        const { m, role } = r;
        if (m.status !== 'playing') return this.error(400, 'match not playing');
        if (n('p_round') !== m.round || n('p_seq') !== m.lastSeq + 1) {
          return { status: 200, body: { ok: false, round: m.round, last_seq: m.lastSeq } };
        }
        const list = m.events.get(m.round) ?? [];
        list.push({ seq: n('p_seq'), author: role, event: b.p_event });
        m.events.set(m.round, list);
        m.lastSeq = n('p_seq');
        return { status: 200, body: { ok: true, round: m.round, last_seq: m.lastSeq } };
      }
      case 'remote_pull': {
        const r = this.role(s('p_code'), s('p_key'));
        if ('status' in r) return r;
        const { m, role } = r;
        const other = m.seen[role === 'host' ? 'guest' : 'host'];
        return {
          status: 200,
          body: {
            role,
            status: m.status,
            round: m.round,
            last_seq: m.lastSeq,
            host: m.host,
            guest: m.guest,
            game: m.game,
            events: (m.events.get(n('p_round')) ?? []).filter((e) => e.seq > n('p_since')),
            messages: m.messages.filter((x) => x.id > n('p_msg_since')),
            other_seen_ago: other === 0 ? null : (this.now() - other) / 1000,
          },
        };
      }
      case 'remote_say': {
        const r = this.role(s('p_code'), s('p_key'));
        if ('status' in r) return r;
        const id = ++this.nextMessage;
        r.m.messages.push({ id, author: r.role, kind: s('p_kind') as RemoteMessage['kind'], text: s('p_text') });
        return { status: 200, body: id };
      }
      case 'remote_rematch': {
        const r = this.role(s('p_code'), s('p_key'));
        if ('status' in r) return r;
        if (r.m.round === n('p_round')) {
          r.m.round += 1;
          r.m.lastSeq = 0;
          r.m.status = 'playing';
          return { status: 200, body: { round: r.m.round, started: true } };
        }
        return { status: 200, body: { round: r.m.round, started: false } };
      }
      case 'remote_close': {
        const r = this.role(s('p_code'), s('p_key'));
        if ('status' in r) return r;
        r.m.status = 'closed';
        return { status: 200, body: true };
      }
    }
    return this.error(404, 'no such function');
  }

  /** A `fetch` that talks to this server, for the real client. */
  fetch: typeof fetch = (input, init) => {
    if (!this.online) return Promise.reject(new TypeError('offline'));
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
    const fn = url.pathname.split('/rpc/')[1] ?? '';
    const body = (typeof init?.body === 'string' ? JSON.parse(init.body) : {}) as Record<string, unknown>;
    const r = this.handle(fn, body);
    return Promise.resolve(new Response(JSON.stringify(r.body), { status: r.status }));
  };
}
