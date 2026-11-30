-- Accounts for DART ("people on this device").
--
-- A person signs in with an email one-time code (Supabase Auth). Their players, games
-- and game events are stored under their own account, so their profile follows them to
-- any device they sign in on. Several people can be signed in on one device; the app
-- pushes each person's own copy of a match to that person's account.
--
-- The table has row-level security on and no policies, and no privileges for anon or
-- authenticated, so it cannot be read or written through the API directly. The only way
-- in is through the functions below, which run as the signed-in user (auth.uid()) and
-- only ever touch that user's own rows. Items are the same small JSON documents as the
-- recovery-code backup (sync_items): events never change once written (first writer
-- wins); players and games are last-writer-wins by the client's timestamp.
--
-- Applied to the DART project as migration "account_sync".

create table if not exists public.acct_items (
  owner uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('player', 'game', 'event')),
  key text not null check (char_length(key) between 1 and 120),
  data jsonb not null,
  client_ts bigint not null,
  server_seq bigint not null default nextval('public.sync_seq'),
  primary key (owner, kind, key)
);

create index if not exists acct_items_pull on public.acct_items (owner, server_seq);

alter table public.acct_items enable row level security;
revoke all on public.acct_items from public, anon, authenticated;

-- Limits per account: 500 items and 1 MB per call, 100,000 items in all.

create or replace function public.acct_push(p_items jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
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
  if v_uid is null then
    raise exception 'not signed in' using errcode = '28000';
  end if;
  if jsonb_typeof(p_items) is distinct from 'array' then
    raise exception 'items must be an array' using errcode = '22023';
  end if;
  if jsonb_array_length(p_items) > 500 then
    raise exception 'too many items in one call' using errcode = '22023';
  end if;
  if octet_length(p_items::text) > 1000000 then
    raise exception 'call too large' using errcode = '22023';
  end if;

  select count(*) into v_count from public.acct_items where owner = v_uid;
  if v_count + jsonb_array_length(p_items) > 100000 then
    raise exception 'account is full' using errcode = '54000';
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
      select data into v_existing from public.acct_items
        where owner = v_uid and kind = 'event' and key = v_k;
      if v_existing is null then
        insert into public.acct_items (owner, kind, key, data, client_ts)
          values (v_uid, 'event', v_k, v_data, v_ts);
        v_accepted := v_accepted + 1;
      elsif v_existing is distinct from v_data then
        v_conflicts := v_conflicts || to_jsonb(v_k);
      end if;
    else
      insert into public.acct_items as t (owner, kind, key, data, client_ts)
        values (v_uid, v_kind, v_k, v_data, v_ts)
        on conflict (owner, kind, key) do update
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

-- Pulls the signed-in user's items changed after p_since, oldest first, up to p_limit (max 500).
-- Returns {"items": [...], "max_seq": n, "more": bool}.
create or replace function public.acct_pull(p_since bigint default 0, p_limit int default 500)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_limit int := least(greatest(coalesce(p_limit, 500), 1), 500);
  v_items jsonb;
  v_max bigint;
  v_more boolean;
begin
  if v_uid is null then
    raise exception 'not signed in' using errcode = '28000';
  end if;

  with page as (
    select kind, key, data, client_ts, server_seq
    from public.acct_items
    where owner = v_uid and server_seq > coalesce(p_since, 0)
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

  return jsonb_build_object('items', v_items, 'max_seq', v_max, 'more', v_more);
end;
$$;

-- Deletes the signed-in user's account and everything stored under it. Returns true.
create or replace function public.acct_delete_account()
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'not signed in' using errcode = '28000';
  end if;
  delete from auth.users where id = v_uid; -- items go with it (on delete cascade)
  return true;
end;
$$;

revoke all on function public.acct_push(jsonb) from public, anon, authenticated;
revoke all on function public.acct_pull(bigint, int) from public, anon, authenticated;
revoke all on function public.acct_delete_account() from public, anon, authenticated;
grant execute on function public.acct_push(jsonb) to authenticated;
grant execute on function public.acct_pull(bigint, int) to authenticated;
grant execute on function public.acct_delete_account() to authenticated;
