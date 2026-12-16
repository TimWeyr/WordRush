-- ============================================================
-- WordRush Migration 0001: RLS & Rollenmodell
-- ============================================================
-- Zweck: Serverseitige Absicherung der Content-Tabellen.
-- Vorher: Editor-Writes liefen nur client-seitig geschützt
--         (verified email check in ProtectedRoute.tsx) über den Anon-Key.
--
-- Ausführen: Supabase Dashboard -> SQL Editor -> gesamtes Script ausführen
--            ODER: supabase db push (bei Nutzung der CLI)
--
-- WICHTIG:
--  1. Nach der Migration musst du dich selbst zum Editor machen:
--       INSERT INTO public.user_roles (user_id, role)
--       VALUES ('DEINE-USER-UUID', 'admin');
--     Deine User-UUID findest du unter Authentication -> Users.
--  2. Das Frontend muss angepasst werden (siehe Hinweis unten im Kommentar),
--     damit Editor-Writes nur noch mit angemeldetem Account laufen.
-- ============================================================

begin;

-- ------------------------------------------------------------
-- 1. Rollen-Tabelle
-- ------------------------------------------------------------
create table if not exists public.user_roles (
  user_id uuid not null primary key references auth.users(id) on delete cascade,
  role    text not null check (role in ('editor', 'admin')),
  created_at timestamptz not null default now()
);

alter table public.user_roles enable row level security;

drop policy if exists "roles_select_own" on public.user_roles;
create policy "roles_select_own"
  on public.user_roles for select
  using (auth.uid() = user_id);

-- Nur Admins dürfen Rollen vergeben/entziehen
drop policy if exists "roles_admin_all" on public.user_roles;
create policy "roles_admin_all"
  on public.user_roles for all
  using (public.is_admin())
  with check (public.is_admin());

grant select on public.user_roles to authenticated;

-- ------------------------------------------------------------
-- 2. Helper-Funktionen (SECURITY DEFINER gegen Rekursions-Falle)
-- ------------------------------------------------------------
create or replace function public.is_editor()
returns boolean
language sql
security definer
set search_path = ''
stable
as $$
  select exists (
    select 1 from public.user_roles
    where user_id = auth.uid() and role in ('editor', 'admin')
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
    select 1 from public.user_roles
    where user_id = auth.uid() and role = 'admin'
  );
$$;

revoke execute on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;
grant execute on function public.is_editor() to authenticated;

-- ------------------------------------------------------------
-- 3. RLS aktivieren auf allen Content-Tabellen
-- ------------------------------------------------------------
alter table public.universes enable row level security;
alter table public.themes    enable row level security;
alter table public.chapters  enable row level security;
alter table public.rounds    enable row level security;
alter table public.items     enable row level security;

-- ------------------------------------------------------------
-- 4. SELECT-Policies: Jeder darf lesen (Spiel lädt Content
--    mit dem Anon-Key, Gäste spielen Free-Tier-Rounds)
-- ------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array['universes', 'themes', 'chapters', 'rounds', 'items']
  loop
    execute format('drop policy if exists "%s_select_all" on public.%I', t, t);
    execute format(
      'create policy "%s_select_all" on public.%I for select using (true)',
      t, t
    );
  end loop;
end $$;

-- ------------------------------------------------------------
-- 5. Write-Policies: Nur Editoren/Admins dürfen Content ändern
-- ------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array['universes', 'themes', 'chapters', 'rounds', 'items']
  loop
    execute format('drop policy if exists "%s_write_editors" on public.%I', t, t);
    execute format(
      'create policy "%s_write_editors" on public.%I for all '
      || 'using (public.is_editor()) with check (public.is_editor())',
      t, t
    );
  end loop;
end $$;

commit;

-- ============================================================
-- FRONTEND-HINWEIS (separater Code-Schritt, NICHT in diesem SQL):
--
-- Aktuell läuft der Editor-Write mit dem Anon-Key ohne Session.
-- Damit die Policies greifen, müssen Writes mit einem
-- ANGEMELDETEN User erfolgen (supabase.auth.getSession() ->
-- derselbe Client). Der Loader muss außerdem vor jedem Write
-- prüfen, dass der eingeloggte User Editor ist:
--
--   const { data: ok } = await supabase.rpc('is_editor');
--   if (!ok) throw new Error('Keine Editor-Berechtigung');
--
-- Solange das nicht umgesetzt ist, schlagen alle Editor-Writes
-- mit RLS-Fehler fehl (new row violates row-level security).
-- Migration daher erst ausführen, wenn der Loader umgestellt ist!
-- ============================================================
