-- ============================================================
-- Branch-Seed. Nicht gegen das Projekt wordRush ausführen.
-- Eine kleine Stellvertreter-Runde, keine Produktivinhalte.
-- ============================================================

insert into public.universes (
  id, name, description, color_primary, color_accent, background_gradient, available, language, uuid
) values (
  'wr_baseline',
  'Baseline',
  'Fixture for branch tests.',
  '#1a3a5f',
  '#7ec8ff',
  '["#0f1038","#272963"]'::jsonb,
  true,
  'de',
  '00000000-0000-4000-8000-000000000001'
) on conflict (uuid) do nothing;

insert into public.themes (
  id, name, description, color_primary, color_accent, background_gradient, universe_uuid, uuid
) values (
  'wr_baseline_theme',
  'Baseline Theme',
  'One theme for the branch fixture.',
  '#2458d6',
  '#7ec8ff',
  '["#10224f","#1a3a5f"]'::jsonb,
  '00000000-0000-4000-8000-000000000001',
  '00000000-0000-4000-8000-000000000002'
) on conflict (uuid) do nothing;

insert into public.chapters (
  id, title, background_gradient, themes_uuid, uuid
) values (
  'wr_baseline_chapter',
  'Baseline Chapter',
  '["#0b1026","#1c2a4a"]'::jsonb,
  '00000000-0000-4000-8000-000000000002',
  '00000000-0000-4000-8000-000000000003'
) on conflict (uuid) do nothing;

insert into public.rounds (
  id, chapter_id, chapter_uuid, level, published, free_tier, game, wave_duration, detail, uuid
) values
  (
    'wr_baseline_free',
    'wr_baseline_chapter',
    '00000000-0000-4000-8000-000000000003',
    1,
    true,
    true,
    'w',
    3,
    'Round detail stays.',
    '00000000-0000-4000-8000-000000000011'
  ),
  (
    'wr_baseline_locked',
    'wr_baseline_chapter',
    '00000000-0000-4000-8000-000000000003',
    1,
    true,
    false,
    'w',
    3,
    null,
    '00000000-0000-4000-8000-000000000012'
  )
on conflict (uuid) do nothing;

insert into public.items (
  uuid, round_uuid, object_type, collectionorder, word, type, points, font_size, details, color
) values
  (
    '00000000-0000-4000-8000-000000000021',
    '00000000-0000-4000-8000-000000000011',
    'base',
    0,
    'Hauptwort',
    'text',
    0,
    13.5,
    'Detailtext Baseline',
    '#d7e6ff'
  ),
  (
    '00000000-0000-4000-8000-000000000022',
    '00000000-0000-4000-8000-000000000011',
    'correct',
    1,
    'Richtig',
    'text',
    100,
    13.5,
    'Richtig-Detail',
    '#4a90e2'
  ),
  (
    '00000000-0000-4000-8000-000000000023',
    '00000000-0000-4000-8000-000000000011',
    'distractor',
    0,
    'Falsch',
    'text',
    50,
    13.5,
    '',
    '#ff6b6b'
  ),
  (
    '00000000-0000-4000-8000-000000000024',
    '00000000-0000-4000-8000-000000000012',
    'base',
    0,
    'Gesperrt',
    'text',
    0,
    13.5,
    'Locked round detail',
    '#d7e6ff'
  ),
  (
    '00000000-0000-4000-8000-000000000025',
    '00000000-0000-4000-8000-000000000012',
    'correct',
    1,
    'Nur mit Konto',
    'text',
    100,
    13.5,
    '',
    '#4a90e2'
  ),
  (
    '00000000-0000-4000-8000-000000000026',
    '00000000-0000-4000-8000-000000000012',
    'distractor',
    0,
    'Ablenker',
    'text',
    50,
    13.5,
    '',
    '#ff6b6b'
  )
on conflict (uuid) do nothing;
