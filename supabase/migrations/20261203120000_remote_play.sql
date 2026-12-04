-- Live remote matches for DART (phase 4, R12 decided: "phones check").
--
-- Two players on two devices share one match through a 6-character code. Each device
-- makes its own secret key (64 hex characters) and sends it with every call; the server
-- keeps only a hash of each. Only the host's and the guest's keys can read or write a
-- match. The server keeps the events of the match in order: an event is accepted only as
-- the next sequence number, so two devices can never write different events in the same
-- place. It does not check the darts against the rules: both devices run the same rules
-- engine and ignore an event the rules reject.
--
-- The tables have row-level security on, no policies and no privileges for the API roles;
-- the only way in is the functions below. Matches not touched for 7 days are deleted.
--
-- Applied to the DART project as migration "remote_play".

create table if not exists public.remote_matches (
  code text primary key check (code ~ '^[A-HJ-NP-Z2-9]{6}$'),
  host_key text not null,
  guest_key text,
  host jsonb not null,
  guest jsonb,
  game jsonb not null,
  status text not null default 'waiting' check (status in ('waiting', 'playing', 'closed')),
  round int not null default 1,
  last_seq int not null default 0,
  host_seen timestamptz not null default now(),
  guest_seen timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.remote_events (
  code text not null references public.remote_matches (code) on delete cascade,
  round int not null,
  seq int not null check (seq between 1 and 5000),
  author text not null check (author in ('host', 'guest')),
  event jsonb not null,
  created_at timestamptz not null default now(),
  primary key (code, round, seq)
);

create table if not exists public.remote_messages (
  id bigserial primary key,
  code text not null references public.remote_matches (code) on delete cascade,
  author text not null check (author in ('host', 'guest')),
  kind text not null default 'say' check (kind in ('say', 'undo-request', 'undo-reject')),
  text text not null check (char_length(text) between 1 and 60),
  created_at timestamptz not null default now()
);

create index if not exists remote_messages_code on public.remote_messages (code, id);
create index if not exists remote_matches_updated on public.remote_matches (updated_at);

alter table public.remote_matches enable row level security;
alter table public.remote_events enable row level security;
alter table public.remote_messages enable row level security;
revoke all on public.remote_matches from public, anon, authenticated;
revoke all on public.remote_events from public, anon, authenticated;
revoke all on public.remote_messages from public, anon, authenticated;
revoke all on sequence public.remote_messages_id_seq from public, anon, authenticated;

-- The hash kept for a device's key. Rejects anything that isn't 64 hex characters.
create or replace function public.remote_key_hash(p_key text)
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

-- 'host' or 'guest' for the key in this match, else an error. Locks the match row.
create or replace function public.remote_role(p_code text, p_key text)
returns text
language plpgsql
set search_path = ''
as $$
declare
  v_hash text := public.remote_key_hash(p_key);
  v public.remote_matches%rowtype;
begin
  select * into v from public.remote_matches where code = upper(p_code) for update;
  if not found then
    raise exception 'no such match' using errcode = 'P0002';
  end if;
  if v.host_key = v_hash then
    update public.remote_matches set host_seen = now() where code = v.code;
    return 'host';
  end if;
  if v.guest_key = v_hash then
    update public.remote_matches set guest_seen = now() where code = v.code;
    return 'guest';
  end if;
  raise exception 'not in this match' using errcode = '42501';
end;
$$;

-- Starts a match: who is hosting and what game. Returns the code.
create or replace function public.remote_create(p_key text, p_host jsonb, p_game jsonb)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_alphabet text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_code text;
  v_try int := 0;
begin
  if jsonb_typeof(p_host) <> 'object' or char_length(coalesce(p_host->>'name', '')) not between 1 and 40
     or char_length(coalesce(p_host->>'id', '')) not between 1 and 80 then
    raise exception 'invalid player' using errcode = '22023';
  end if;
  if jsonb_typeof(p_game) <> 'object' or (p_game->>'type') not in ('x01', 'cricket')
     or octet_length(p_game::text) > 4000 then
    raise exception 'invalid game' using errcode = '22023';
  end if;
  delete from public.remote_matches where updated_at < now() - interval '7 days';
  loop
    v_try := v_try + 1;
    v_code := '';
    for i in 1..6 loop
      v_code := v_code || substr(v_alphabet, 1 + floor(random() * 32)::int, 1);
    end loop;
    begin
      insert into public.remote_matches (code, host_key, host, game)
      values (v_code, public.remote_key_hash(p_key), p_host, p_game);
      return v_code;
    exception when unique_violation then
      if v_try >= 10 then
        raise;
      end if;
    end;
  end loop;
end;
$$;

-- Joins a match as the guest (or rejoins with the same key). Returns the match.
create or replace function public.remote_join(p_code text, p_key text, p_guest jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_hash text := public.remote_key_hash(p_key);
  v public.remote_matches%rowtype;
begin
  if jsonb_typeof(p_guest) <> 'object' or char_length(coalesce(p_guest->>'name', '')) not between 1 and 40
     or char_length(coalesce(p_guest->>'id', '')) not between 1 and 80 then
    raise exception 'invalid player' using errcode = '22023';
  end if;
  select * into v from public.remote_matches where code = upper(p_code) for update;
  if not found or v.status = 'closed' then
    raise exception 'no such match' using errcode = 'P0002';
  end if;
  if v.host_key = v_hash then
    raise exception 'that is your own match' using errcode = '22023';
  end if;
  if v.guest_key is null then
    update public.remote_matches
       set guest_key = v_hash, guest = p_guest, guest_seen = now(), updated_at = now()
     where code = v.code
     returning * into v;
  elsif v.guest_key <> v_hash then
    raise exception 'match is full' using errcode = '42501';
  else
    update public.remote_matches set guest_seen = now() where code = v.code returning * into v;
  end if;
  return jsonb_build_object('code', v.code, 'host', v.host, 'guest', v.guest, 'game', v.game,
                            'status', v.status, 'round', v.round);
end;
$$;

-- The host starts the match once the guest is in.
create or replace function public.remote_start(p_code text, p_key text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if public.remote_role(p_code, p_key) <> 'host' then
    raise exception 'only the host can start' using errcode = '42501';
  end if;
  update public.remote_matches
     set status = 'playing', updated_at = now()
   where code = upper(p_code) and guest_key is not null and status = 'waiting';
  return found;
end;
$$;

-- Adds the next event of the current round. Returns {"ok": true}, or {"ok": false,
-- "last_seq": n} when the sequence number isn't the next one (someone wrote first).
create or replace function public.remote_append(p_code text, p_key text, p_round int, p_seq int, p_event jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role text := public.remote_role(p_code, p_key);
  v public.remote_matches%rowtype;
begin
  if jsonb_typeof(p_event) <> 'object' or octet_length(p_event::text) > 4000 then
    raise exception 'invalid event' using errcode = '22023';
  end if;
  select * into v from public.remote_matches where code = upper(p_code);
  if v.status <> 'playing' then
    raise exception 'match not playing' using errcode = '22023';
  end if;
  if p_round <> v.round or p_seq <> v.last_seq + 1 then
    return jsonb_build_object('ok', false, 'round', v.round, 'last_seq', v.last_seq);
  end if;
  insert into public.remote_events (code, round, seq, author, event)
  values (v.code, v.round, p_seq, v_role, p_event);
  update public.remote_matches set last_seq = p_seq, updated_at = now() where code = v.code;
  return jsonb_build_object('ok', true, 'round', v.round, 'last_seq', p_seq);
end;
$$;

-- Everything a device needs: the match, the events of a round after a sequence number,
-- new messages, and how long ago the other device was last heard from.
create or replace function public.remote_pull(p_code text, p_key text, p_round int, p_since int, p_msg_since bigint)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role text := public.remote_role(p_code, p_key);
  v public.remote_matches%rowtype;
  v_events jsonb;
  v_messages jsonb;
  v_other timestamptz;
begin
  select * into v from public.remote_matches where code = upper(p_code);
  select coalesce(jsonb_agg(jsonb_build_object('seq', e.seq, 'author', e.author, 'event', e.event) order by e.seq), '[]'::jsonb)
    into v_events
    from (select * from public.remote_events
           where code = v.code and round = p_round and seq > p_since
           order by seq limit 500) e;
  select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'author', m.author, 'kind', m.kind, 'text', m.text) order by m.id), '[]'::jsonb)
    into v_messages
    from (select * from public.remote_messages
           where code = v.code and id > p_msg_since order by id limit 50) m;
  v_other := case when v_role = 'host' then v.guest_seen else v.host_seen end;
  return jsonb_build_object(
    'role', v_role, 'status', v.status, 'round', v.round, 'last_seq', v.last_seq,
    'host', v.host, 'guest', v.guest, 'game', v.game,
    'events', v_events, 'messages', v_messages,
    'other_seen_ago', case when v_other is null then null else extract(epoch from now() - v_other) end
  );
end;
$$;

-- A quick message, or an undo request or refusal.
create or replace function public.remote_say(p_code text, p_key text, p_kind text, p_text text)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role text := public.remote_role(p_code, p_key);
  v_id bigint;
begin
  if (select count(*) from public.remote_messages where code = upper(p_code)) >= 300 then
    raise exception 'too many messages' using errcode = '54000';
  end if;
  insert into public.remote_messages (code, author, kind, text)
  values (upper(p_code), v_role, p_kind, p_text)
  returning id into v_id;
  return v_id;
end;
$$;

-- Starts the next match with the same code. Only the first call for a round moves it on:
-- returns {"round": n, "started": true} to the device that did, false to the other.
create or replace function public.remote_rematch(p_code text, p_key text, p_round int)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role text := public.remote_role(p_code, p_key);
  v public.remote_matches%rowtype;
begin
  update public.remote_matches
     set round = round + 1, last_seq = 0, status = 'playing', updated_at = now()
   where code = upper(p_code) and round = p_round
  returning * into v;
  if found then
    return jsonb_build_object('round', v.round, 'started', true, 'by', v_role);
  end if;
  select * into v from public.remote_matches where code = upper(p_code);
  return jsonb_build_object('round', v.round, 'started', false, 'by', v_role);
end;
$$;

-- Ends a match for both devices (the host leaving the waiting room, or either leaving).
create or replace function public.remote_close(p_code text, p_key text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.remote_role(p_code, p_key);
  update public.remote_matches set status = 'closed', updated_at = now() where code = upper(p_code);
  return true;
end;
$$;

revoke all on function public.remote_key_hash(text) from public, anon, authenticated;
revoke all on function public.remote_role(text, text) from public, anon, authenticated;
revoke all on function public.remote_create(text, jsonb, jsonb) from public, anon, authenticated;
revoke all on function public.remote_join(text, text, jsonb) from public, anon, authenticated;
revoke all on function public.remote_start(text, text) from public, anon, authenticated;
revoke all on function public.remote_append(text, text, int, int, jsonb) from public, anon, authenticated;
revoke all on function public.remote_pull(text, text, int, int, bigint) from public, anon, authenticated;
revoke all on function public.remote_say(text, text, text, text) from public, anon, authenticated;
revoke all on function public.remote_rematch(text, text, int) from public, anon, authenticated;
revoke all on function public.remote_close(text, text) from public, anon, authenticated;
grant execute on function public.remote_create(text, jsonb, jsonb) to anon, authenticated;
grant execute on function public.remote_join(text, text, jsonb) to anon, authenticated;
grant execute on function public.remote_start(text, text) to anon, authenticated;
grant execute on function public.remote_append(text, text, int, int, jsonb) to anon, authenticated;
grant execute on function public.remote_pull(text, text, int, int, bigint) to anon, authenticated;
grant execute on function public.remote_say(text, text, text, text) to anon, authenticated;
grant execute on function public.remote_rematch(text, text, int) to anon, authenticated;
grant execute on function public.remote_close(text, text) to anon, authenticated;
