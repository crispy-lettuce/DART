-- Keep-alive endpoint for the scheduled GitHub Action
-- (.github/workflows/supabase-keep-alive.yml).
-- A read-only query is enough to count as database activity, so this is a
-- SECURITY INVOKER function with no table behind it.
--
-- Applied to the DART project on 29 Nov 2026 as migration "keep_alive_read_only".
-- It replaces the first version (22 Nov, "keep_alive_heartbeat"), which used a
-- heartbeat table and a SECURITY DEFINER function.

drop function if exists public.keep_alive();
drop table if exists public.heartbeat;

create or replace function public.keep_alive()
returns timestamptz
language sql
stable
security invoker
set search_path = ''
as $$ select now(); $$;

revoke all on function public.keep_alive() from public;
grant execute on function public.keep_alive() to anon;
