-- ============================================================
-- WordRush Migration 0002: Atomare Runden-Befehle
-- ============================================================
-- SECURITY INVOKER. Die Tabellenrechte und die Editor-Policies
-- aus 0001 gelten für den Aufrufer. is_editor() bricht zusätzlich
-- ab, bevor etwas geschrieben wird.
--
-- rounds.id ist global eindeutig. Es wird kein zweiter Unique-Index
-- auf (id, chapter_uuid) angelegt. Eine bestehende Runde wird über
-- ihre UUID adressiert. Weicht das Kapitel ab, ist das ein Konflikt.
--
-- Die Item-Spalte heißt details. font_size bleibt double precision.
-- ============================================================

begin;

create or replace function public.save_complete_item(
  p_chapter_id text,
  p_round jsonb,
  p_items jsonb
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_chapter_uuid uuid;
  v_round_uuid uuid;
  v_existing_chapter uuid;
  v_existing_updated timestamptz;
  v_item jsonb;
  v_base_count integer;
begin
  if not public.is_editor() then
    raise exception 'Keine Editor-Berechtigung';
  end if;

  if p_round is null or coalesce(p_round->>'id', '') = '' then
    raise exception 'Runde ohne id';
  end if;

  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Item-Liste fehlt';
  end if;

  select count(*) into v_base_count
  from jsonb_array_elements(p_items) as entry
  where entry->>'object_type' = 'base';

  if v_base_count <> 1 then
    raise exception 'Genau eine Base erforderlich';
  end if;

  select c.uuid into v_chapter_uuid
  from public.chapters c
  where c.id = p_chapter_id;

  if v_chapter_uuid is null then
    raise exception 'Chapter "%" nicht gefunden', p_chapter_id;
  end if;

  if coalesce(p_round->>'uuid', '') <> '' then
    select r.uuid, r.chapter_uuid, r.updated_at
      into v_round_uuid, v_existing_chapter, v_existing_updated
    from public.rounds r
    where r.uuid = (p_round->>'uuid')::uuid;

    if v_round_uuid is null then
      raise exception 'Round "%" nicht gefunden', p_round->>'uuid';
    end if;

    if v_existing_chapter is distinct from v_chapter_uuid then
      raise exception 'Kapitelzuordnung von Round "%" weicht ab', v_round_uuid;
    end if;

    if coalesce(p_round->>'updated_at', '') = ''
       or v_existing_updated is distinct from (p_round->>'updated_at')::timestamptz then
      raise exception 'Round "%" wurde inzwischen gespeichert', v_round_uuid;
    end if;

    update public.rounds r set
      level = (p_round->>'level')::integer,
      published = coalesce((p_round->>'published')::boolean, false),
      game = p_round->>'game',
      free_tier = coalesce((p_round->>'free_tier')::boolean, false),
      wave_duration = (p_round->>'wave_duration')::numeric,
      intro_text = p_round->>'intro_text',
      meta_source = p_round->>'meta_source',
      detail = p_round->>'detail',
      meta_tags = (
        select array_agg(value::text)
        from jsonb_array_elements_text(coalesce(p_round->'meta_tags', '[]'::jsonb)) as value
      ),
      meta_related = (
        select array_agg(value::text)
        from jsonb_array_elements_text(coalesce(p_round->'meta_related', '[]'::jsonb)) as value
      ),
      meta_difficulty_scaling = p_round->'meta_difficulty_scaling',
      label = coalesce(p_round->>'label', r.label),
      source = coalesce(p_round->>'source', r.source),
      updated_at = now()
    where r.uuid = v_round_uuid;
  else
    insert into public.rounds (
      id, chapter_id, chapter_uuid, level, published, game,
      free_tier, wave_duration, intro_text,
      meta_source, detail, meta_tags, meta_related, meta_difficulty_scaling,
      label, source, updated_at
    ) values (
      p_round->>'id',
      p_chapter_id,
      v_chapter_uuid,
      (p_round->>'level')::integer,
      coalesce((p_round->>'published')::boolean, false),
      p_round->>'game',
      coalesce((p_round->>'free_tier')::boolean, false),
      (p_round->>'wave_duration')::numeric,
      p_round->>'intro_text',
      p_round->>'meta_source',
      p_round->>'detail',
      (
        select array_agg(value::text)
        from jsonb_array_elements_text(coalesce(p_round->'meta_tags', '[]'::jsonb)) as value
      ),
      (
        select array_agg(value::text)
        from jsonb_array_elements_text(coalesce(p_round->'meta_related', '[]'::jsonb)) as value
      ),
      p_round->'meta_difficulty_scaling',
      p_round->>'label',
      p_round->>'source',
      now()
    )
    returning uuid into v_round_uuid;
  end if;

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
      level, source, details
    ) values (
      v_round_uuid,
      v_item->>'object_type',
      coalesce((v_item->>'collectionorder')::integer, 0),
      v_item->>'word',
      v_item->>'type',
      v_item->>'image',
      v_item->>'context',
      v_item->>'behavior',
      (v_item->>'damage')::integer,
      v_item->>'redirect',
      (v_item->>'spawn_position')::double precision,
      (v_item->>'spawn_spread')::double precision,
      (v_item->>'spawn_delay')::double precision,
      (v_item->>'speed')::double precision,
      (v_item->>'points')::integer,
      (v_item->>'hp')::integer,
      v_item->>'sound',
      v_item->>'color',
      v_item->>'variant',
      (v_item->>'font_size')::double precision,
      coalesce((v_item->>'pulsate')::boolean, false),
      coalesce((v_item->>'shake')::boolean, false),
      coalesce((v_item->>'glow')::boolean, false),
      (v_item->>'tier')::integer,
      (v_item->>'size')::double precision,
      v_item->>'appearance',
      v_item->>'pattern',
      coalesce((v_item->>'level')::smallint, 1),
      coalesce(v_item->>'source', ''),
      coalesce(v_item->>'details', '')
    );
  end loop;

  return v_round_uuid;
end;
$$;

create or replace function public.delete_round_cascade(
  p_round_uuid uuid
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if not public.is_editor() then
    raise exception 'Keine Editor-Berechtigung';
  end if;

  delete from public.items where round_uuid = p_round_uuid;
  delete from public.rounds where uuid = p_round_uuid;
end;
$$;

revoke all on function public.save_complete_item(text, jsonb, jsonb) from public, anon;
revoke all on function public.delete_round_cascade(uuid) from public, anon;
grant execute on function public.save_complete_item(text, jsonb, jsonb) to authenticated;
grant execute on function public.delete_round_cascade(uuid) to authenticated;

commit;
