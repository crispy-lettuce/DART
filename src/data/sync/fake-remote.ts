import { type PulledItem, type Remote, RemoteError, type SyncItem } from './remote';

/** An in-memory stand-in for the backup server, with the same rules as the SQL functions. */
export class FakeRemote implements Remote {
  vaults = new Map<string, Map<string, PulledItem>>();
  seq = 0;
  online = true;
  calls: string[] = [];
  failWith: string | null = null;

  private check(): void {
    if (!this.online) throw new RemoteError('offline', true);
    if (this.failWith) throw new RemoteError(this.failWith, false, 500);
  }

  push(key: string, items: SyncItem[]) {
    this.calls.push('push');
    this.check();
    if (items.length > 500) throw new RemoteError('too many items', false, 400);
    const v = this.vaults.get(key) ?? new Map<string, PulledItem>();
    this.vaults.set(key, v);
    let accepted = 0;
    const conflicts: string[] = [];
    for (const it of items) {
      const id = `${it.kind}:${it.key}`;
      const cur = v.get(id);
      if (it.kind === 'event') {
        if (!cur) {
          v.set(id, { ...it, seq: ++this.seq });
          accepted++;
        } else if (JSON.stringify(cur.data) !== JSON.stringify(it.data)) conflicts.push(it.key);
      } else if (!cur || it.ts >= cur.ts) {
        v.set(id, { ...it, seq: ++this.seq });
        accepted++;
      }
    }
    return Promise.resolve({ accepted, conflicts });
  }

  pull(key: string, since: number, limit = 500) {
    this.calls.push('pull');
    this.check();
    const v = this.vaults.get(key);
    if (!v) return Promise.resolve({ exists: false, items: [], maxSeq: since, more: false });
    const all = [...v.values()].filter((i) => i.seq > since).sort((a, b) => a.seq - b.seq);
    const items = all.slice(0, limit);
    return Promise.resolve({
      exists: true,
      items,
      maxSeq: items.at(-1)?.seq ?? since,
      more: all.length > limit,
    });
  }

  remove(key: string) {
    this.calls.push('remove');
    this.check();
    return Promise.resolve(this.vaults.delete(key));
  }
}
