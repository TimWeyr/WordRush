-- Tagesmissionen, besiegte Endgegner und die Auswahl im Hangar gehören dem
-- Konto. Belohnungen werden nur ergänzt, nie überschrieben: So können zwei
-- Geräte gleichzeitig spielen, ohne sich Tage oder Siege wegzunehmen.
-- Freigeschaltet wird nur das Aussehen, daher genügt die Prüfung im Spiel.

begin;

create table if not exists public.wordrush_rewards (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind text not null check (kind in ('daily', 'boss')),
  -- daily: Kalendertag des Geräts, boss: Universum/Planet
  key text not null check (char_length(key) between 1 and 200
    and (kind <> 'daily' or key ~ '^\d{4}-\d{2}-\d{2}$')),
  created_at timestamptz not null default now(),
  primary key (user_id, kind, key)
);

create table if not exists public.wordrush_loadouts (
  user_id uuid not null primary key default auth.uid() references auth.users (id) on delete cascade,
  ship text check (char_length(ship) <= 60),
  laser text check (char_length(laser) <= 60),
  -- Zeitpunkt der Auswahl auf dem Gerät. Die neuere gewinnt.
  chosen_at timestamptz not null default now()
);

alter table public.wordrush_rewards enable row level security;
alter table public.wordrush_loadouts enable row level security;

drop policy if exists wordrush_rewards_select_own on public.wordrush_rewards;
create policy wordrush_rewards_select_own on public.wordrush_rewards
  for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists wordrush_rewards_insert_own on public.wordrush_rewards;
create policy wordrush_rewards_insert_own on public.wordrush_rewards
  for insert to authenticated with check ((select auth.uid()) = user_id);

drop policy if exists wordrush_loadouts_select_own on public.wordrush_loadouts;
create policy wordrush_loadouts_select_own on public.wordrush_loadouts
  for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists wordrush_loadouts_insert_own on public.wordrush_loadouts;
create policy wordrush_loadouts_insert_own on public.wordrush_loadouts
  for insert to authenticated with check ((select auth.uid()) = user_id);
drop policy if exists wordrush_loadouts_update_own on public.wordrush_loadouts;
create policy wordrush_loadouts_update_own on public.wordrush_loadouts
  for update to authenticated using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

revoke all on table public.wordrush_rewards, public.wordrush_loadouts from public, anon, authenticated;
grant select, insert on table public.wordrush_rewards to authenticated;
grant select, insert, update on table public.wordrush_loadouts to authenticated;

commit;
