-- Remote play: the answer "allow" to an undo request (docs/REMOTE.md, "Undo").
alter table public.remote_messages drop constraint remote_messages_kind_check;
alter table public.remote_messages add constraint remote_messages_kind_check
  check (kind in ('say', 'undo-request', 'undo-reject', 'undo-allow'));
