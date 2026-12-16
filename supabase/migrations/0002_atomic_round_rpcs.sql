-- ============================================================
-- WordRush Migration 0002: Atomare Round-Write-RPCs
-- ============================================================
-- Zweck: Ersetzt das nicht-transaktionale Delete + Re-Insert
--        Muster aus SupabaseLoader.saveCompleteItem() und
--        deleteRound(). Ein Fehler mitten im Write hinterließ
--        bisher Rounds mit verlorenen Items - jetzt läuft alles
--        in EINER Postgres-Transaktion.
--
-- Ausführen: Supabase Dashboard -> SQL Editor -> gesamtes Script
--
-- Aufruf später aus dem Frontend:
--   await supabase.rpc('save_complete_item', {
--     p_chapter_id: 'F32_Depression',   -- chapters.id (lesbar)
--     p_round:      { ...roundSpalten als JSON },
--     p_items:      [ {...}, {...} ]    -- alle Items des Rounds
--   });
--   await supabase.rpc('delete_round_cascade', { p_round_uuid: '...' });
-- ============================================================

begin;

-- Der Upsert-Konflikt-Ziel-Index. Falls dieser Schritt mit
-- "could not create unique index" fehlschlägt, existieren Duplikate:
--   select id, count(*) from public.rounds group by id, chapter_uuid having count(*) > 1;
-- Diese zuerst bereinigen!
create unique index if not exists rounds_id_chapter_uuid_uniq
  on public.rounds (id, chapter_uuid);

create or replace function public.save_complete_item(
  p_chapter_id text,
  p_round      jsonb,
  p_items      jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_chapter_uuid text;
  v_round_uuid   text;
  v_item         jsonb;
begin
  -- Chapter auflösen (chapters.id ist der menschenlesbare Key)
  select c.uuid into v_chapter_uuid
  from public.chapters c
  where c.id = p_chapter_id;

  if v_chapter_uuid is null then
    raise exception 'Chapter "%" nicht gefunden', p_chapter_id;
  end if;

  -- Round anlegen oder updaten (Schlüssel: id + chapter_uuid)
  insert into public.rounds (
    id, chapter_id, chapter_uuid, level, published, game,
    free_tier, wave_duration, intro_text,
    meta_source, detail, meta_tags, meta_related, meta_difficulty_scaling,
    updated_at
  ) values (
    p_round->>'id',
    p_chapter_id,
    v_chapter_uuid,
    (p_round->>'level')::int,
    coalesce((p_round->>'published')::boolean, false),
    p_round->>'game',
    coalesce((p_round->>'free_tier')::boolean, false),
    (p_round->>'wave_duration')::numeric,
    p_round->>'intro_text',
    p_round->>'meta_source',
    p_round->>'detail',
    (select array_agg(value::text) from jsonb_array_elements_text(p_round->'meta_tags') as value),
    (select array_agg(value::text) from jsonb_array_elements_text(p_round->'meta_related') as value),
    p_round->'meta_difficulty_scaling',
    now()
  )
  on conflict (id, chapter_uuid) do update set
    level                   = excluded.level,
    published               = excluded.published,
    game                    = excluded.game,
    free_tier               = excluded.free_tier,
    wave_duration           = excluded.wave_duration,
    intro_text              = excluded.intro_text,
    meta_source             = excluded.meta_source,
    detail                  = excluded.detail,
    meta_tags               = excluded.meta_tags,
    meta_related            = excluded.meta_related,
    meta_difficulty_scaling = excluded.meta_difficulty_scaling,
    updated_at              = now();

  select r.uuid into v_round_uuid
  from public.rounds r
  where r.id = p_round->>'id' and r.chapter_uuid = v_chapter_uuid;

  if v_round_uuid is null then
    raise exception 'Round "%" konnte nach Upsert nicht gelesen werden', p_round->>'id';
  end if;

  -- Alle alten Items in derselben Transaktion ersetzen
  delete from public.items where round_uuid = v_round_uuid;

  for v_item in select * from jsonb_array_elements(p_items)
  loop
    insert into public.items (
      round_uuid, object_type, collectionorder,
      word, type, image, context, behavior,
      damage, redirect,
      spawn_position, spawn_spread, spawn_delay,
      speed, points, hp, sound,
      color, variant, font_size, pulsate, shake, glow,
      tier, size, appearance, pattern,
      level, source, detail
    ) values (
      v_round_uuid,
      v_item->>'object_type',
      (v_item->>'collectionorder')::int,
      v_item->>'word',
      v_item->>'type',
      v_item->>'image',
      v_item->>'context',
      v_item->>'behavior',
      (v_item->>'damage')::int,
      v_item->>'redirect',
      (v_item->>'spawn_position')::double precision,
      (v_item->>'spawn_spread')::double precision,
      (v_item->>'spawn_delay')::double precision,
      (v_item->>'speed')::double precision,
      (v_item->>'points')::int,
      (v_item->>'hp')::int,
      v_item->>'sound',
      v_item->>'color',
      v_item->>'variant',
      (v_item->>'font_size')::int,
      coalesce((v_item->>'pulsate')::boolean, false),
      coalesce((v_item->>'shake')::boolean, false),
      coalesce((v_item->>'glow')::boolean, false),
      (v_item->>'tier')::int,
      (v_item->>'size')::double precision,
      v_item->>'appearance',
      v_item->>'pattern',
      coalesce((v_item->>'level')::int, 1),
      v_item->>'source',
      v_item->>'detail'
    );
  end loop;

  return v_round_uuid;
end;
$$;

-- ------------------------------------------------------------
-- Atomares Round-Löschen (Items + Round in einer Transaktion)
-- ------------------------------------------------------------
create or replace function public.delete_round_cascade(
  p_round_uuid text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.items  where round_uuid = p_round_uuid;
  delete from public.rounds where uuid      = p_round_uuid;
end;
$$;

commit;

-- Berechtigungen: RPCs nur für angemeldete Editoren
revoke execute on function public.save_complete_item(text, jsonb, jsonb) from public, anon;
revoke execute on function public.delete_round_cascade(text) from public, anon;

grant execute on function public.save_complete_item(text, jsonb, jsonb) to authenticated;
grant execute on function public.delete_round_cascade(text) to authenticated;

-- Hinweis: Die Funktionen sind SECURITY DEFINER und umgehen damit RLS.
-- Das ist gewollt (atomarer Write), Zugriff wird über den grant auf
-- 'authenticated' geregelt. Wenn Migration 0001 aktiv ist, kannst du
-- die grants stattdessen einschränken:
--   revoke execute on function public.save_complete_item(...) from authenticated;
--   -- und im Frontend vorher prüfen: supabase.rpc('is_editor')
