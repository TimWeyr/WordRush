import { describe, expect, it } from 'vitest';
import type { Item } from '@/types/content.types';
import type { ItemRow, RoundRow } from '@/types/database.types';
import type { Json } from '@/types/content.database';
import { buildCopyArgs, buildSaveCompleteItemArgs } from '@/infra/editor/roundPayload';

function record(value: Json): { [key: string]: Json | undefined } {
  if (value && typeof value === 'object' && !Array.isArray(value)) return value;
  throw new Error('expected object');
}

function list(value: Json): Json[] {
  if (Array.isArray(value)) return value;
  throw new Error('expected array');
}

function sampleItem(overrides: Partial<Item> = {}): Item {
  return {
    id: 'wr_payload',
    theme: 'theme',
    chapter: 'chapter',
    level: 1,
    published: true,
    game: 'w',
    freeTier: true,
    waveDuration: 3,
    base: {
      word: 'aufwachen',
      type: 'text',
      visual: { fontSize: 13.5, color: '#ffffff' },
    },
    correct: [
      {
        entry: { word: 'wach', type: 'text' },
        spawnPosition: 0.2,
        spawnSpread: 0.05,
        speed: 1,
        points: 100,
        pattern: 'linear_inward',
        context: 'morgen',
        details: 'yes detail',
        visual: { fontSize: 13.5 },
        collectionOrder: 1,
      },
      {
        entry: { word: 'hell', type: 'text' },
        spawnPosition: 0.8,
        spawnSpread: 0.05,
        speed: 1,
        points: 40,
        pattern: 'linear_inward',
        context: '',
        visual: {},
      },
    ],
    distractors: [
      {
        entry: { word: 'schlaf', type: 'text' },
        spawnPosition: 0.5,
        spawnSpread: 0.05,
        speed: 1,
        points: 50,
        damage: 1,
        redirect: 'nein',
        context: '',
        visual: { fontSize: 12 },
      },
    ],
    meta: {
      source: 'probe',
      detail: 'round detail',
      tags: ['a'],
      difficultyScaling: {
        speedMultiplierPerReplay: 1.1,
        colorContrastFade: false,
      },
    },
    ...overrides,
  };
}

describe('buildSaveCompleteItemArgs', () => {
  it('keeps one base, then the correct answers in their given order, then distractors', () => {
    const result = buildSaveCompleteItemArgs(sampleItem(), 'chapter');
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const items = list(result.args.p_items).map(record);
    expect(items.map((entry) => entry.object_type)).toEqual(['base', 'correct', 'correct', 'distractor']);
    expect(items.map((entry) => entry.word)).toEqual(['aufwachen', 'wach', 'hell', 'schlaf']);
    expect(items.filter((entry) => entry.object_type === 'base')).toHaveLength(1);
  });

  it('keeps font size 13.5 and the detail text on the real column name', () => {
    const result = buildSaveCompleteItemArgs(sampleItem(), 'chapter');
    if (!result.ok) throw new Error(result.error);
    const items = list(result.args.p_items).map(record);
    const base = items[0];
    const correct = items[1];
    expect(base.font_size).toBe(13.5);
    expect(correct.font_size).toBe(13.5);
    expect(correct.details).toBe('yes detail');
    expect(record(result.args.p_round).detail).toBe('round detail');
  });

  it('sends empty optional fields as null and omits the round uuid for a new round', () => {
    const result = buildSaveCompleteItemArgs(sampleItem({
      base: { type: 'text', visual: {} },
      meta: { difficultyScaling: { speedMultiplierPerReplay: 1.1, colorContrastFade: false } },
    }), 'chapter');
    if (!result.ok) throw new Error(result.error);
    const round = record(result.args.p_round);
    const base = record(list(result.args.p_items)[0]);
    expect(round.uuid).toBeUndefined();
    expect(round.updated_at).toBeUndefined();
    expect(base.word).toBeNull();
    expect(base.font_size).toBeNull();
    expect(round.meta_tags).toEqual([]);
  });

  it('refuses an existing round that has no loaded timestamp', () => {
    const result = buildSaveCompleteItemArgs(sampleItem({ roundUuid: '00000000-0000-4000-8000-000000000099' }), 'chapter');
    expect(result).toEqual({ ok: false, error: 'Runde ohne geladenen Speicherzeitpunkt' });
  });

  it('passes the loaded timestamp through unchanged', () => {
    const loaded = '2000-01-01T00:00:00.000Z';
    const result = buildSaveCompleteItemArgs(sampleItem({
      roundUuid: '00000000-0000-4000-8000-000000000099',
      loadedUpdatedAt: loaded,
    }), 'chapter');
    if (!result.ok) throw new Error(result.error);
    const round = record(result.args.p_round);
    expect(round.uuid).toBe('00000000-0000-4000-8000-000000000099');
    expect(round.updated_at).toBe(loaded);
  });
});

describe('buildCopyArgs', () => {
  it('copies font size and details and does not send the source uuid', () => {
    const result = buildCopyArgs(sourceRound(), [sourceItem()], 'chapter_002', 'chapter');
    if (!result.ok) throw new Error(result.error);
    const round = record(result.args.p_round);
    const item = record(list(result.args.p_items)[0]);
    expect(round.id).toBe('chapter_002');
    expect(round.uuid).toBeUndefined();
    expect(item.font_size).toBe(13.5);
    expect(item.details).toBe('copied detail');
    expect(item.object_type).toBe('base');
  });

  it('rejects a copy with no items', () => {
    const result = buildCopyArgs(sourceRound(), [], 'chapter_002', 'chapter');
    expect(result).toEqual({ ok: false, error: 'Item-Liste fehlt' });
  });
});

function sourceRound(): RoundRow {
  return {
    id: 'chapter_001',
    chapter_id: 'chapter',
    chapter_uuid: '00000000-0000-4000-8000-000000000010',
    created_at: null,
    detail: 'round detail',
    free_tier: true,
    game: 'w',
    intro_text: null,
    label: 'label',
    level: 1,
    meta_difficulty_scaling: null,
    meta_related: [],
    meta_source: null,
    meta_tags: [],
    published: true,
    source: 'probe',
    updated_at: '2000-01-01T00:00:00.000Z',
    uuid: '00000000-0000-4000-8000-000000000011',
    wave_duration: 3,
  };
}

function sourceItem(): ItemRow {
  return {
    appearance: null,
    behavior: null,
    collectionorder: 0,
    color: null,
    context: null,
    created_at: null,
    damage: null,
    details: 'copied detail',
    font_size: 13.5,
    glow: false,
    hp: null,
    image: null,
    level: 1,
    object_type: 'base',
    pattern: null,
    points: null,
    pulsate: false,
    redirect: null,
    round_id: 'chapter_001',
    round_uuid: '00000000-0000-4000-8000-000000000011',
    shake: false,
    size: null,
    sound: null,
    source: '',
    spawn_delay: null,
    spawn_position: null,
    spawn_spread: null,
    speed: null,
    tier: null,
    type: 'text',
    updated_at: null,
    uuid: '00000000-0000-4000-8000-000000000012',
    variant: null,
    word: 'aufwachen',
  };
}
