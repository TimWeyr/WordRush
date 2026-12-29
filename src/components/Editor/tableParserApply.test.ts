import { describe, expect, it } from 'vitest';
import type { Item } from '@/types/content.types';
import type { ParsedItemData } from './textParser';
import { applyParsedItems } from './tableParserApply';

function makeExistingItem(id = 'F32_001'): Item {
  return {
    id,
    theme: 'icd10',
    chapter: 'F32',
    level: 1,
    published: true,
    game: 'sw',
    base: {
      word: 'Depression',
      type: 'word',
      context: 'Alt',
      visual: { color: '#112233', variant: 'hexagon', fontSize: 1 },
    },
    correct: [
      {
        entry: { word: 'Antriebsmangel', type: 'word' },
        spawnPosition: 0.42,
        spawnSpread: 0.05,
        speed: 0.95,
        points: 200,
        pattern: 'linear_inward',
        hp: 2,
        collectionOrder: 1,
        context: 'alter Kontext',
        level: 1,
        visual: { color: '#00ff88', variant: 'star', fontSize: 1.1 },
      },
    ],
    distractors: [
      {
        entry: { word: 'Manie', type: 'word' },
        spawnPosition: 0.77,
        spawnSpread: 0.06,
        speed: 1.25,
        points: 50,
        damage: 3,
        redirect: 'F30',
        context: 'alt',
        level: 1,
        visual: { color: '#ff3333', variant: 'spike', fontSize: 1 },
      },
    ],
    meta: {
      source: 'ICD-10',
      detail: 'altes Detail',
      tags: ['affektiv'],
      related: ['F33_001'],
      difficultyScaling: { speedMultiplierPerReplay: 0.1, colorContrastFade: false },
    },
  };
}

describe('tableParserApply', () => {
  it('updates an existing item by rid while preserving spawn/visual/unrelated fields and appending new words', () => {
    const existing = makeExistingItem('F32_001');
    const parsed: ParsedItemData = {
      rid: 'F32_001',
      base: 'Depression',
      baseContext: 'Neuer Basis-Kontext',
      level: 3,
      corrects: [
        { word: 'Antriebsmangel', context: 'neuer Kontext', order: 2, level: 2 },
        { word: 'Freudlosigkeit', context: 'neu', order: 3, level: 1 },
      ],
      distractors: [
        { word: 'Manie', redirect: 'F30.1', context: 'neu', level: 2 },
        { word: 'Demenz', redirect: 'F00', context: 'kognitiv', level: 1 },
      ],
      tags: ['F32', 'Kern'],
    };

    const res = applyParsedItems([existing], [parsed], {
      chapterId: 'F32',
      themeId: 'icd10',
      rand: () => 0.5,
    });

    expect(res.warnings).toEqual([]);
    expect(res.updateCount).toBe(1);
    expect(res.createCount).toBe(0);
    expect(res.itemsToSave).toHaveLength(1);

    const updated = res.nextItems[0];
    expect(updated.level).toBe(3);
    expect(updated.base.context).toBe('Neuer Basis-Kontext');
    // Preserved untouched fields on matched correct entry
    expect(updated.correct[0].spawnPosition).toBe(0.42);
    expect(updated.correct[0].visual.color).toBe('#00ff88');
    expect(updated.correct[0].context).toBe('neuer Kontext');
    expect(updated.correct[0].collectionOrder).toBe(2);
    // Appended new correct entry
    expect(updated.correct).toHaveLength(2);
    expect(updated.correct[1].entry.word).toBe('Freudlosigkeit');
    // Preserved + appended distractor
    expect(updated.distractors[0].damage).toBe(3);
    expect(updated.distractors[0].redirect).toBe('F30.1');
    expect(updated.distractors).toHaveLength(2);
    expect(updated.distractors[1].entry.word).toBe('Demenz');
    // Meta: source/detail preserved when omitted, tags replaced when provided
    expect(updated.meta.source).toBe('ICD-10');
    expect(updated.meta.detail).toBe('altes Detail');
    expect(updated.meta.tags).toEqual(['F32', 'Kern']);
    expect(updated.meta.related).toEqual(['F33_001']);
  });

  it('creates new items with sequentially incremented chapter-prefixed IDs', () => {
    const existing = [makeExistingItem('F32_004')];
    const parsedBatch: ParsedItemData[] = [
      {
        base: 'Schlafstörung',
        baseContext: '',
        level: 2,
        corrects: [{ word: 'Insomnie', context: '', order: 1 }],
        distractors: [{ word: 'Narkolepsie', redirect: 'G47', context: '' }],
      },
      {
        cid: 'F32_EXTRA',
        base: 'Suizidalität',
        baseContext: 'Notfall',
        level: 4,
        game: 's',
        corrects: [{ word: 'Akut', context: '', order: 1 }],
        distractors: [],
      },
    ];

    const res = applyParsedItems(existing, parsedBatch, {
      chapterId: 'F32',
      themeId: 'icd10',
      rand: () => 0.25,
    });

    expect(res.warnings).toEqual([]);
    expect(res.createCount).toBe(2);
    expect(res.updateCount).toBe(0);
    expect(res.nextItems.map((i) => i.id)).toEqual(['F32_004', 'F32_005', 'F32_EXTRA_006']);
    expect(res.nextItems[2].chapter).toBe('F32_EXTRA');
    expect(res.nextItems[2].game).toBe('s');
  });

  it('emits warnings and skips unknown rid or invalid chapter ID', () => {
    const res = applyParsedItems(
      [makeExistingItem('F32_001')],
      [
        {
          rid: 'DOES_NOT_EXIST',
          base: 'X',
          baseContext: '',
          level: 1,
          corrects: [],
          distractors: [],
        },
        {
          cid: 'UNKNOWN',
          base: 'Y',
          baseContext: '',
          level: 1,
          corrects: [],
          distractors: [],
        },
      ],
      { chapterId: 'F32', themeId: 'icd10' },
    );

    expect(res.itemsToSave).toHaveLength(0);
    expect(res.warnings).toHaveLength(2);
    expect(res.warnings[0].severity).toBe('warning');
    expect(res.warnings[1].severity).toBe('error');
  });
});
