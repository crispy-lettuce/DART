import type { PulledItem, SyncItem } from '../sync/remote';

interface Reply {
  status: number;
  body: unknown;
}

/**
 * An in-memory stand-in for the account side of the server (email and password sign-in and the
 * `acct_*` functions), with the same rules as the real ones. Used by the unit and browser tests.
 * `handle` is the HTTP surface, so the real clients run against it unchanged.
 */
export class FakeAccountServer {
  online = true;
  calls: string[] = [];
  private seq = 0;
  private users = new Map<string, string>(); // email → id
  private passwords = new Map<string, string>(); // email → password
  private access = new Map<string, string>(); // access token → user id
  private refresh = new Map<string, string>(); // refresh token → user id
  private tokenCount = 0;
  readonly items = new Map<string, Map<string, PulledItem>>(); // user id → "kind:key" → item

  /** Adds an account, as the owner does in the Supabase dashboard (Authentication → Users → Add user). */
  addUser(email: string, password: string): string {
    const e = email.trim().toLowerCase();
    const id = this.users.get(e) ?? crypto.randomUUID();
    this.users.set(e, id);
    this.passwords.set(e, password);
    return id;
  }

  /** Makes every access token stop working (as if they had run out). */
  expireAccessTokens(): void {
    this.access.clear();
  }
  /** Makes every refresh token stop working (as if the sign-in had been revoked). */
  revokeSessions(): void {
    this.access.clear();
    this.refresh.clear();
  }
  userIdFor(email: string): string | undefined {
    return this.users.get(email.trim().toLowerCase());
  }

  private newSession(userId: string, email: string): Reply {
    const n = ++this.tokenCount;
    const a = `access-${n}`;
    const r = `refresh-${n}`;
    this.access.set(a, userId);
    this.refresh.set(r, userId);
    return {
      status: 200,
      body: { access_token: a, refresh_token: r, expires_in: 3600, user: { id: userId, email } },
    };
  }

  private user(headers: Record<string, string>): string | null {
    const auth = headers.authorization ?? headers.Authorization ?? '';
    return this.access.get(auth.replace(/^Bearer /, '')) ?? null;
  }

  /** The player an account is linked to: the newest player item that names the account. */
  playerOf(userId: string): { id: string; name: string } | null {
    const players = [...(this.items.get(userId)?.values() ?? [])]
      .filter((i) => i.kind === 'player' && (i.data as { userId?: string }).userId === userId)
      .sort((x, y) => y.seq - x.seq);
    return (players[0]?.data as { id: string; name: string } | undefined) ?? null;
  }

  private store(owner: string, items: SyncItem[]): Reply {
    if (items.length > 500) return { status: 400, body: { message: 'too many items' } };
    const mine = this.items.get(owner) ?? new Map<string, PulledItem>();
    this.items.set(owner, mine);
    let accepted = 0;
    const conflicts: string[] = [];
    for (const it of items) {
      const k = `${it.kind}:${it.key}`;
      const cur = mine.get(k);
      if (it.kind === 'event') {
        if (!cur) {
          mine.set(k, { ...it, seq: ++this.seq });
          accepted++;
        } else if (JSON.stringify(cur.data) !== JSON.stringify(it.data)) conflicts.push(it.key);
      } else if (!cur || it.ts >= cur.ts) {
        mine.set(k, { ...it, seq: ++this.seq });
        accepted++;
      }
    }
    return { status: 200, body: { accepted, conflicts } };
  }

  /** Answers one request. `path` is what follows the host, e.g. `/auth/v1/logout`. */
  handle(path: string, headers: Record<string, string>, body: unknown): Reply {
    this.calls.push((path.split('?')[0] ?? path).replace(/^\/(auth|rest)\/v1\/(rpc\/)?/, ''));
    const b = (body ?? {}) as Record<string, string | undefined>;
    if (path.startsWith('/auth/v1/token') && path.includes('grant_type=password')) {
      const email = (b.email ?? '').toLowerCase();
      if (!this.users.has(email) || this.passwords.get(email) !== b.password)
        return { status: 400, body: { error_code: 'invalid_credentials', msg: 'Invalid login credentials' } };
      return this.newSession(this.users.get(email) as string, email);
    }
    if (path.startsWith('/auth/v1/token')) {
      const id = this.refresh.get(b.refresh_token ?? '');
      if (!id) return { status: 400, body: { error_description: 'Invalid Refresh Token' } };
      this.refresh.delete(b.refresh_token ?? '');
      const email = [...this.users].find(([, v]) => v === id)?.[0] ?? '';
      return this.newSession(id, email);
    }
    if (path.startsWith('/auth/v1/logout')) {
      const id = this.user(headers);
      if (id) for (const [k, v] of [...this.refresh]) if (v === id) this.refresh.delete(k);
      return { status: 204, body: null };
    }
    if (path.startsWith('/rest/v1/rpc/acct_')) {
      const id = this.user(headers);
      if (!id) return { status: 401, body: { message: 'JWT expired' } };
      const mine = this.items.get(id) ?? new Map<string, PulledItem>();
      this.items.set(id, mine);
      if (path.endsWith('acct_push')) {
        return this.store(id, (body as { p_items?: SyncItem[] } | null)?.p_items ?? []);
      }
      if (path.endsWith('acct_members')) {
        const members = [...this.users].map(([email, userId]) => {
          const player = this.playerOf(userId);
          return { user_id: userId, player, email: player ? null : email };
        });
        return { status: 200, body: members };
      }
      if (path.endsWith('acct_push_for')) {
        const q = body as { p_owner?: string; p_items?: SyncItem[] } | null;
        const owner = q?.p_owner ?? '';
        if (![...this.users.values()].includes(owner)) return { status: 400, body: { message: 'no such member' } };
        const items = q?.p_items ?? [];
        const current = this.playerOf(owner);
        for (const it of items) {
          if (it.kind !== 'player') continue;
          const d = it.data as { id?: string; userId?: string };
          if (d.userId !== owner || d.id !== it.key || (current && current.id !== it.key)) {
            return { status: 403, body: { message: "that is not this member's player" } };
          }
        }
        return this.store(owner, items);
      }
      if (path.endsWith('acct_pull') || path.endsWith('acct_pull_for')) {
        const q = body as { p_owner?: string; p_since?: number; p_limit?: number };
        let source = mine;
        if (path.endsWith('acct_pull_for')) {
          if (![...this.users.values()].includes(q.p_owner ?? ''))
            return { status: 400, body: { message: 'no such member' } };
          source = this.items.get(q.p_owner ?? '') ?? new Map<string, PulledItem>();
        }
        const since = q.p_since ?? 0;
        const limit = q.p_limit ?? 500;
        const all = [...source.values()].filter((i) => i.seq > since).sort((x, y) => x.seq - y.seq);
        const items = all.slice(0, limit);
        return { status: 200, body: { items, max_seq: items.at(-1)?.seq ?? since, more: all.length > limit } };
      }
      if (path.endsWith('acct_delete_account')) {
        this.items.delete(id);
        for (const [k, v] of [...this.access]) if (v === id) this.access.delete(k);
        for (const [k, v] of [...this.refresh]) if (v === id) this.refresh.delete(k);
        for (const [e, v] of [...this.users]) if (v === id) this.users.delete(e);
        return { status: 200, body: true };
      }
    }
    return { status: 404, body: { message: 'not found' } };
  }

  /** A `fetch` that talks to this server, for the real clients. */
  fetch: typeof fetch = (input, init) => {
    if (!this.online) return Promise.reject(new TypeError('offline'));
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
    const headers = Object.fromEntries(Object.entries((init?.headers ?? {}) as Record<string, string>));
    const body: unknown = typeof init?.body === 'string' ? JSON.parse(init.body) : null;
    const r = this.handle(url.pathname + url.search, headers, body);
    return Promise.resolve(
      new Response(r.body === null ? null : JSON.stringify(r.body), {
        status: r.status,
        headers: { 'content-type': 'application/json' },
      }),
    );
  };
}
