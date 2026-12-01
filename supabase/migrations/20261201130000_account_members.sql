-- Members: everyone with a DART account can see the others, and record matches for them.
--
-- DART's accounts are a small, known group: the owner adds each person by hand in the
-- Supabase dashboard and public sign-up is off (docs/ACCOUNTS.md). Members trust each
-- other, so:
--
--   * acct_members() lists every account and the player it is linked to, so any device
--     with someone signed in can offer all members when adding players to a match.
--   * acct_push_for(owner, items) lets a signed-in member save a match to another
--     member's account (that member played on this device without signing in here), and
--     give a member who has never set up their player one.
--
-- acct_push keeps its behaviour; its body moves into acct_store so both share it.
-- The same rules apply: events first-writer-wins, players and games last-writer-wins by
-- the client's timestamp, 500 items / 1 MB per call, 100,000 items per account.
--
-- The member list is also who remote play (planned) will invite: an account id is a
-- person's identity across devices.
--
-- Applied to the DART project as migration "account_members".

-- Stores items under p_owner. Not callable through the API: only the functions below use it.
create or replace function public.acct_store(p_owner uuid, p_items jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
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

  select count(*) into v_count from public.acct_items where owner = p_owner;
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
        where owner = p_owner and kind = 'event' and key = v_k;
      if v_existing is null then
        insert into public.acct_items (owner, kind, key, data, client_ts)
          values (p_owner, 'event', v_k, v_data, v_ts);
        v_accepted := v_accepted + 1;
      elsif v_existing is distinct from v_data then
        v_conflicts := v_conflicts || to_jsonb(v_k);
      end if;
    else
      insert into public.acct_items as t (owner, kind, key, data, client_ts)
        values (p_owner, v_kind, v_k, v_data, v_ts)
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

-- Unchanged behaviour: stores the signed-in user's own items.
create or replace function public.acct_push(p_items jsonb)
returns jsonb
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
  return public.acct_store(v_uid, p_items);
end;
$$;

-- The player an account is linked to: the newest player item that names this account.
create or replace function public.acct_player_of(p_owner uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select data from public.acct_items
  where owner = p_owner and kind = 'player' and data ->> 'userId' = p_owner::text
  order by server_seq desc
  limit 1;
$$;

-- Every member, oldest account first: [{"user_id", "player": {...} | null, "email": text | null}].
-- The email address is only included while the member has no player yet, so they can be told apart.
create or replace function public.acct_members()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_out jsonb;
begin
  if auth.uid() is null then
    raise exception 'not signed in' using errcode = '28000';
  end if;
  select coalesce(jsonb_agg(m order by created_at), '[]'::jsonb) into v_out
  from (
    select u.created_at,
           jsonb_build_object(
             'user_id', u.id,
             'player', p.player,
             'email', case when p.player is null then u.email end
           ) as m
    from auth.users u
    cross join lateral (select public.acct_player_of(u.id) as player) p
    where u.deleted_at is null
  ) s;
  return v_out;
end;
$$;

-- Stores items in another member's account. Games and events are always allowed (a match
-- they played in); a player only if it is that member's player, or they have none yet.
create or replace function public.acct_push_for(p_owner uuid, p_items jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_item jsonb;
  v_current jsonb;
begin
  if v_uid is null then
    raise exception 'not signed in' using errcode = '28000';
  end if;
  if p_owner is null or not exists (select 1 from auth.users where id = p_owner and deleted_at is null) then
    raise exception 'no such member' using errcode = '22023';
  end if;
  if jsonb_typeof(p_items) is distinct from 'array' then
    raise exception 'items must be an array' using errcode = '22023';
  end if;

  v_current := public.acct_player_of(p_owner);
  for v_item in select * from jsonb_array_elements(p_items) loop
    if v_item ->> 'kind' = 'player' then
      if v_item -> 'data' ->> 'userId' is distinct from p_owner::text
         or v_item -> 'data' ->> 'id' is distinct from v_item ->> 'key'
         or (v_current is not null and v_current ->> 'id' is distinct from v_item ->> 'key') then
        raise exception 'that is not this member''s player' using errcode = '42501';
      end if;
    end if;
  end loop;

  return public.acct_store(p_owner, p_items);
end;
$$;

revoke all on function public.acct_store(uuid, jsonb) from public, anon, authenticated;
revoke all on function public.acct_player_of(uuid) from public, anon, authenticated;
revoke all on function public.acct_push(jsonb) from public, anon, authenticated;
revoke all on function public.acct_members() from public, anon, authenticated;
revoke all on function public.acct_push_for(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.acct_push(jsonb) to authenticated;
grant execute on function public.acct_members() to authenticated;
grant execute on function public.acct_push_for(uuid, jsonb) to authenticated;
