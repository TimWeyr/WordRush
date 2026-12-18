-- Spielzüge gehören dem Spieler. Der PDF-Export liest nur die eigenen Zeilen.
-- Gäste schreiben weiter ohne user_id. TRUNCATE hängt nicht an RLS.

begin;

alter table public.game_events enable row level security;

drop policy if exists game_events_select_own on public.game_events;
create policy game_events_select_own
  on public.game_events
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists game_events_insert_own on public.game_events;
create policy game_events_insert_own
  on public.game_events
  for insert
  to authenticated
  with check (
    user_id = (select auth.uid())
    or user_id is null
  );

drop policy if exists game_events_insert_guest on public.game_events;
create policy game_events_insert_guest
  on public.game_events
  for insert
  to anon
  with check (user_id is null);

revoke all on table public.game_events from public, anon, authenticated;
grant select on table public.game_events to authenticated;
grant insert on table public.game_events to anon, authenticated;

commit;
