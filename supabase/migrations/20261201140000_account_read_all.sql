-- Every member can read every member's account (their player, matches and darts), so any
-- device where someone is signed in can show everyone's full profile and stats, not only
-- the matches played on that device.
--
-- DART's accounts are a small group chosen by the owner, who has decided all stats are
-- visible to all members (docs/ACCOUNTS.md). Read-only: writing to another member's
-- account stays limited to acct_push_for.
--
-- Applied to the DART project as migration "account_read_all".

-- Pulls p_owner's items changed after p_since, oldest first, up to p_limit (max 500).
-- Same shape as acct_pull: {"items": [...], "max_seq": n, "more": bool}.
create or replace function public.acct_pull_for(p_owner uuid, p_since bigint default 0, p_limit int default 500)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_limit int := least(greatest(coalesce(p_limit, 500), 1), 500);
  v_items jsonb;
  v_max bigint;
  v_more boolean;
begin
  if auth.uid() is null then
    raise exception 'not signed in' using errcode = '28000';
  end if;
  if p_owner is null or not exists (select 1 from auth.users where id = p_owner and deleted_at is null) then
    raise exception 'no such member' using errcode = '22023';
  end if;

  with page as (
    select kind, key, data, client_ts, server_seq
    from public.acct_items
    where owner = p_owner and server_seq > coalesce(p_since, 0)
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

revoke all on function public.acct_pull_for(uuid, bigint, int) from public, anon, authenticated;
grant execute on function public.acct_pull_for(uuid, bigint, int) to authenticated;
