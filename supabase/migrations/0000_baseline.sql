-- ============================================================
-- WordRush Migration 0000: Schema-Baseline der fünf Inhaltstabellen
-- ============================================================
-- Stand: 16.12.2026, gelesen aus Projekt wordRush (lvawknllwslmfutvxomj).
-- Ohne Daten. Ohne RLS. Grants entsprechen dem damaligen Zustand:
-- anon und authenticated haben SELECT, INSERT, UPDATE, DELETE,
-- TRUNCATE, REFERENCES und TRIGGER. 0001 engt das ein.
--
-- Nicht gegen das bestehende Projekt wordRush ausführen.
-- Die Tabellen existieren dort bereits. Diese Datei wird auf
-- Produktion nur als bereits angewendet markiert, unmittelbar
-- bevor ein db push sie sonst neu anlegen würde. Das passiert
-- nicht in Phase 0.
--
-- Ein leerer Preview-Branch führt 0000, danach 0001 und 0002 aus.
-- Testdaten liegen in supabase/seed.sql und gehören nur auf den Branch.
-- ============================================================

begin;

create table public.universes (
  id text not null,
  name text not null,
  description text,
  color_primary text,
  color_accent text,
  background_gradient jsonb,
  laser_color text,
  icon text,
  available boolean default true,
  language text,
  music text,
  particle_effect text,
  ship_skin text,
  meta jsonb,
  created_at timestamptz default timezone('utc'::text, now()),
  updated_at timestamptz default timezone('utc'::text, now()),
  uuid uuid not null default gen_random_uuid(),
  constraint universes_pkey primary key (uuid),
  constraint universes_id_key unique (id),
  constraint universes_uuid_unique unique (uuid)
);

create table public.themes (
  id text not null,
  obsoloete_uuid uuid,
  name text not null,
  description text,
  color_primary text,
  color_accent text,
  background_gradient jsonb,
  laser_color text,
  icon text,
  music jsonb,
  particle_effect text,
  created_at timestamptz default timezone('utc'::text, now()),
  updated_at timestamptz default timezone('utc'::text, now()),
  uuid uuid not null default gen_random_uuid(),
  universe_uuid uuid not null,
  constraint themes_pkey primary key (uuid),
  constraint themes_id_key unique (id),
  constraint themes_uuid_unique unique (uuid),
  constraint themes_universe_fk foreign key (universe_uuid) references public.universes (uuid) on delete cascade
);

create index idx_themes_universe_uuid on public.themes (universe_uuid);

create table public.chapters (
  id text,
  title text,
  description text,
  backgroundimage text,
  background_gradient jsonb,
  meta jsonb,
  created_at timestamptz default timezone('utc'::text, now()),
  updated_at timestamptz default timezone('utc'::text, now()),
  uuid uuid not null default gen_random_uuid(),
  themes_uuid_backup text,
  themes_uuid uuid,
  constraint chapters_pkey primary key (uuid),
  constraint chapters_id_key unique (id),
  constraint chapters_uuid_unique unique (uuid),
  constraint chapters_theme_fk foreign key (themes_uuid) references public.themes (uuid) on delete cascade
);

create index idx_chapters_themes_uuid on public.chapters (themes_uuid);

create table public.rounds (
  id text not null,
  chapter_id text,
  level integer,
  published boolean default true,
  wave_duration numeric,
  meta_source text,
  meta_tags text[],
  meta_difficulty_scaling jsonb,
  created_at timestamptz default timezone('utc'::text, now()),
  updated_at timestamptz default timezone('utc'::text, now()),
  chapter_uuid uuid,
  uuid uuid not null default gen_random_uuid(),
  free_tier boolean not null default false,
  intro_text text,
  meta_related text[],
  source text,
  detail text,
  label text,
  game text default 'sw'::text,
  constraint rounds_pkey primary key (uuid),
  constraint rounds_id_key unique (id),
  constraint rounds_uuid_key unique (uuid),
  constraint rounds_uuid_unique unique (uuid),
  constraint rounds_chapter_fk foreign key (chapter_uuid) references public.chapters (uuid) on delete cascade
);

create index idx_rounds_chapter_uuid on public.rounds (chapter_uuid);

create table public.items (
  round_id text,
  object_type text not null,
  collectionorder integer default 0,
  word text,
  type text,
  image text,
  context text,
  behavior text,
  damage integer,
  redirect text,
  spawn_position double precision,
  spawn_spread double precision,
  spawn_delay double precision,
  speed double precision,
  points integer,
  hp integer,
  sound text,
  color text,
  variant text,
  pulsate boolean,
  font_size double precision,
  created_at timestamptz default timezone('utc'::text, now()),
  updated_at timestamptz default timezone('utc'::text, now()),
  round_uuid uuid not null,
  uuid uuid not null default gen_random_uuid(),
  tier integer,
  size double precision,
  appearance text,
  glow boolean not null default false,
  shake boolean not null default false,
  pattern text,
  source text default ''::text,
  details text default ''::text,
  level smallint default 1,
  constraint items_pkey primary key (uuid),
  constraint items_uuid_unique unique (uuid),
  constraint items_object_type_check check (
    object_type = any (array['base'::text, 'correct'::text, 'distractor'::text, 'bonus'::text])
  ),
  constraint items_round_uuid_fkey foreign key (round_uuid) references public.rounds (uuid)
);

create index idx_items_round_uuid on public.items (round_uuid);

-- Bewusst der offene Zustand vom 16.12.2026. 0001 entzieht ihn.
grant select, insert, update, delete, truncate, references, trigger
  on public.universes, public.themes, public.chapters, public.rounds, public.items
  to anon, authenticated, service_role;

commit;
