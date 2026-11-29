-- Automatic backup ("sync") for DART.
--
-- A device that turns backup on has a secret recovery code. The app sends a key
-- derived from that code (the code itself never leaves the device); the server
-- stores only a hash of that key. The tables below have row-level security on
-- and no policies, and no privileges for anon or authenticated, so they cannot be
-- read or written through the API directly. The only way in is through the three
-- functions at the bottom, and each needs the key. Without the key nothing can be
-- listed, read, guessed at in small steps, or deleted.
--
-- Items are small JSON documents: players, games, and the events of each game.
-- Events never change once written (first writer wins). Players and games are
-- last-writer-wins by the client's timestamp.
--
-- Applied to the DART project as migration "backup_sync".

create sequence if not exists public.sync_seq;

create table if not exists public.sync_vaults (
  id text primary key,                        -- sha256 of the key, hex
  created_at timestamptz not null default now(),
  last_seen timestamptz not null default now()
);

create table if not exists public.sync_items (
  vault text not null references public.sync_vaults (id) on delete cascade,
  kind text not null check (kind in ('player', 'game', 'event')),
  key text not null check (char_length(key) between 1 and 120),
  data jsonb not null,
  client_ts bigint not null,
  server_seq bigint not null default nextval('public.sync_seq'),
  primary key (vault, kind, key)
);

create index if not exists sync_items_pull on public.sync_items (vault, server_seq);

alter table public.sync_vaults enable row level security;
alter table public.sync_items enable row level security;
revoke all on public.sync_vaults from public, anon, authenticated;
revoke all on public.sync_items from public, anon, authenticated;
revoke all on sequence public.sync_seq from public, anon, authenticated;

-- Limits per vault (a whole club's history is a small fraction of these).
-- Items per call: 500. Bytes per call: 1 MB. Items per vault: 100,000.

create or replace function public.sync_vault_id(p_key text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
begin
  if p_key is null or p_key !~ '^[0-9a-f]{64}$' then
    raise exception 'invalid key' using errcode = '22023';
  end if;
  return encode(sha256(convert_to(p_key, 'utf8')), 'hex');
end;
$$;

-- Pushes items. Returns {"accepted": n, "conflicts": ["game:seq", ...]}.
-- A conflict is an event whose position already holds a different event.
create or replace function public.sync_push(p_key text, p_items jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id text := public.sync_vault_id(p_key);
  v_item jsonb;
  v_kind text;
  v_k text;
  v_data jsonb;
  v_ts bigint;
  v_accepted int := 0;
  v_conflicts jsonb := '[]'::jsonb;
  v_count bigint;
  v_existing jsonb;
begin
  if jsonb_typeof(p_items) is distinct from 'array' then
    raise exception 'items must be an array' using errcode = '22023';
  end if;
  if jsonb_array_length(p_items) > 500 then
    raise exception 'too many items in one call' using errcode = '22023';
  end if;
  if octet_length(p_items::text) > 1000000 then
    raise exception 'call too large' using errcode = '22023';
  end if;

  insert into public.sync_vaults (id) values (v_id)
    on conflict (id) do update set last_seen = now();

  select count(*) into v_count from public.sync_items where vault = v_id;
  if v_count + jsonb_array_length(p_items) > 100000 then
    raise exception 'vault is full' using errcode = '54000';
  end if;

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_kind := v_item ->> 'kind';
    v_k := v_item ->> 'key';
    v_data := v_item -> 'data';
    v_ts := (v_item ->> 'ts')::bigint;
    if v_kind not in ('player', 'game', 'event') or v_k is null or v_data is null or v_ts is null then
      raise exception 'bad item' using errcode = '22023';
    end if;

    if v_kind = 'event' then
      select data into v_existing from public.sync_items
        where vault = v_id and kind = 'event' and key = v_k;
      if v_existing is null then
        insert into public.sync_items (vault, kind, key, data, client_ts)
          values (v_id, 'event', v_k, v_data, v_ts);
        v_accepted := v_accepted + 1;
      elsif v_existing is distinct from v_data then
        v_conflicts := v_conflicts || to_jsonb(v_k);
      end if;
    else
      insert into public.sync_items as t (vault, kind, key, data, client_ts)
        values (v_id, v_kind, v_k, v_data, v_ts)
        on conflict (vault, kind, key) do update
          set data = excluded.data,
              client_ts = excluded.client_ts,
              server_seq = nextval('public.sync_seq')
          where excluded.client_ts >= t.client_ts;
      v_accepted := v_accepted + 1;
    end if;
  end loop;

  return jsonb_build_object('accepted', v_accepted, 'conflicts', v_conflicts);
end;
$$;

-- Pulls items changed after p_since, oldest first, up to p_limit (max 500).
-- Returns {"exists": bool, "items": [...], "max_seq": n, "more": bool}.
create or replace function public.sync_pull(p_key text, p_since bigint default 0, p_limit int default 500)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id text := public.sync_vault_id(p_key);
  v_limit int := least(greatest(coalesce(p_limit, 500), 1), 500);
  v_items jsonb;
  v_max bigint;
  v_more boolean;
  v_exists boolean;
begin
  select exists (select 1 from public.sync_vaults where id = v_id) into v_exists;
  if not v_exists then
    return jsonb_build_object('exists', false, 'items', '[]'::jsonb, 'max_seq', coalesce(p_since, 0), 'more', false);
  end if;

  update public.sync_vaults set last_seen = now() where id = v_id;

  with page as (
    select kind, key, data, client_ts, server_seq
    from public.sync_items
    where vault = v_id and server_seq > coalesce(p_since, 0)
    order by server_seq
    limit v_limit + 1
  ), shown as (
    select * from page order by server_seq limit v_limit
  )
  select
    coalesce(jsonb_agg(jsonb_build_object('kind', kind, 'key', key, 'data', data, 'ts', client_ts, 'seq', server_seq)
                       order by server_seq), '[]'::jsonb),
    coalesce(max(server_seq), coalesce(p_since, 0)),
    (select count(*) from page) > v_limit
  into v_items, v_max, v_more
  from shown;

  return jsonb_build_object('exists', true, 'items', v_items, 'max_seq', v_max, 'more', v_more);
end;
$$;

-- Deletes the whole vault and everything in it. Returns whether it existed.
create or replace function public.sync_delete(p_key text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id text := public.sync_vault_id(p_key);
  v_n int;
begin
  delete from public.sync_vaults where id = v_id;
  get diagnostics v_n = row_count;
  return v_n > 0;
end;
$$;

revoke all on function public.sync_vault_id(text) from public, anon, authenticated;
revoke all on function public.sync_push(text, jsonb) from public, anon, authenticated;
revoke all on function public.sync_pull(text, bigint, int) from public, anon, authenticated;
revoke all on function public.sync_delete(text) from public, anon, authenticated;
grant execute on function public.sync_push(text, jsonb) to anon;
grant execute on function public.sync_pull(text, bigint, int) to anon;
grant execute on function public.sync_delete(text) to anon;
