-- Keep-alive endpoint for the scheduled GitHub Action
-- (.github/workflows/supabase-keep-alive.yml).
-- A read-only query is enough to count as database activity, so this is a
-- SECURITY INVOKER function with no table behind it.
--
-- Note: the first version applied on 22 Nov 2026 (migration
-- "keep_alive_heartbeat") used a heartbeat table and a SECURITY DEFINER
-- function. This file is the intended replacement; it is awaiting approval
-- to run on the project.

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
