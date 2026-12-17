-- ============================================================
-- WordRush Migration 0001: RLS und Rollen
-- ============================================================
-- Läuft nach 0000 auf einem leeren Branch, oder auf der Produktion,
-- wo die Tabellen schon existieren. Der erste Admin wird danach
-- getrennt eingetragen, nicht in diesem Skript. Der bestehende
-- Editor schreibt weiter direkt in die Tabellen; das darf er nur
-- noch mit der Rolle editor oder admin.
--
-- Der erste Admin umgeht RLS, weil das Dashboard als Tabellenbesitzer
-- schreibt. Die Zeile gehört nicht in dieses Skript:
--   insert into public.user_roles (user_id, role)
--   values ('DEINE-USER-UUID', 'admin');
-- ============================================================

begin;

create table if not exists public.user_roles (
  user_id uuid not null primary key references auth.users (id) on delete cascade,
  role text not null check (role in ('editor', 'admin')),
  created_at timestamptz not null default now()
);

create or replace function public.is_editor()
returns boolean
language sql
security definer
set search_path = ''
stable
as $$
  select exists (
    select 1
    from public.user_roles
    where user_id = (select auth.uid())
      and role in ('editor', 'admin')
  );
$$;

create or replace function public.is_admin()
returns boolean
language sql
security definer
set search_path = ''
stable
as $$
  select exists (
    select 1
    from public.user_roles
    where user_id = (select auth.uid())
      and role = 'admin'
  );
$$;

revoke all on function public.is_editor() from public, anon;
revoke all on function public.is_admin() from public, anon;
grant execute on function public.is_editor() to authenticated;
grant execute on function public.is_admin() to authenticated;

alter table public.user_roles enable row level security;

drop policy if exists "roles_select_own" on public.user_roles;
create policy "roles_select_own"
  on public.user_roles
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "roles_admin_all" on public.user_roles;
create policy "roles_admin_all"
  on public.user_roles
  for all
  to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

revoke all on table public.user_roles from public, anon, authenticated;
grant select, insert, update, delete on table public.user_roles to authenticated;

-- TRUNCATE hängt nicht an RLS. Beide API-Rollen verlieren es,
-- zusammen mit jedem Schreibrecht, das anon nicht braucht.
revoke all on table
  public.universes,
  public.themes,
  public.chapters,
  public.rounds,
  public.items
from public, anon, authenticated;

grant select on table
  public.universes,
  public.themes,
  public.chapters,
  public.rounds,
  public.items
to anon, authenticated;

grant insert, update, delete on table
  public.universes,
  public.themes,
  public.chapters,
  public.rounds,
  public.items
to authenticated;

alter table public.universes enable row level security;
alter table public.themes enable row level security;
alter table public.chapters enable row level security;
alter table public.rounds enable row level security;
alter table public.items enable row level security;

do $$
declare
  t text;
begin
  foreach t in array array['universes', 'themes', 'chapters', 'rounds', 'items']
  loop
    execute format('drop policy if exists "%s_select_all" on public.%I', t, t);
    execute format('drop policy if exists "%s_write_editors" on public.%I', t, t);
    execute format('drop policy if exists "%s_insert_editors" on public.%I', t, t);
    execute format('drop policy if exists "%s_update_editors" on public.%I', t, t);
    execute format('drop policy if exists "%s_delete_editors" on public.%I', t, t);

    execute format(
      'create policy "%s_select_all" on public.%I for select to anon, authenticated using (true)',
      t, t
    );
    execute format(
      'create policy "%s_insert_editors" on public.%I for insert to authenticated with check ((select public.is_editor()))',
      t, t
    );
    execute format(
      'create policy "%s_update_editors" on public.%I for update to authenticated using ((select public.is_editor())) with check ((select public.is_editor()))',
      t, t
    );
    execute format(
      'create policy "%s_delete_editors" on public.%I for delete to authenticated using ((select public.is_editor()))',
      t, t
    );
  end loop;
end $$;

commit;
