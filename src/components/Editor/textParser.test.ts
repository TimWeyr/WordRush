import { describe, expect, it } from 'vitest';
import { itemToText, parseText } from './textParser';
import type { Item } from '@/types/content.types';

describe('textParser', () => {
  it('does not leak cid./rid. from item 1 to subsequent items', () => {
    const input = [
      'cid. F32_Depression',
      'rid. F32_001',
      'b. Wort 1 | Kontext 1',
      'c. Richtig 1 | ctx 1 | 0 | 1',
      '',
      'b. Wort 2',
      'c. Richtig 2 | ctx 2 | 0 | 2',
      'd. Falsch 2 | Hinweis | ctx d | 1',
      'l. 2',
    ].join('\n');

    const result = parseText(input);
    expect(result.errors).toEqual([]);
    expect(result.data).toHaveLength(2);
    expect(result.data![0].cid).toBe('F32_Depression');
    expect(result.data![0].rid).toBe('F32_001');
    expect(result.data![1].cid).toBeUndefined();
    expect(result.data![1].rid).toBeUndefined();
    expect(result.data![1].base).toBe('Wort 2');
  });

  it('keeps cid./rid. before a second item attached to item 2 without overwriting item 1', () => {
    const input = [
      'cid. ChA',
      'rid. ChA_001',
      'b. Eins',
      'c. Ok 1',
      '',
      'cid. ChB',
      'rid. ChB_002',
      'b. Zwei',
      'c. Ok 2',
    ].join('\n');

    const result = parseText(input);
    expect(result.errors).toEqual([]);
    expect(result.data).toHaveLength(2);
    expect(result.data![0]).toMatchObject({ cid: 'ChA', rid: 'ChA_001', base: 'Eins' });
    expect(result.data![1]).toMatchObject({ cid: 'ChB', rid: 'ChB_002', base: 'Zwei' });
  });

  it('rejects c./d./s./t./g. after cid./rid. without crashing when b. is missing', () => {
    const input = ['cid. ChA', 'c. OhneBase'].join('\n');
    const result = parseText(input);
    expect(result.data).toBeNull();
    expect(result.errors.some(e => e.line === 2 && e.message.includes('base word'))).toBe(true);
  });

  it('reports real 1-based editor line numbers including comments and blank lines', () => {
    const input = ['# Kommentar', '', 'b. Basis', 'c. Gut', '', 'x. Ungültig'].join('\n');
    const result = parseText(input);
    expect(result.data).toBeNull();
    expect(result.errors).toEqual([{ line: 6, message: 'Unknown line format: x. Ungültig' }]);
  });

  it('requires at least one correct entry per item', () => {
    const input = ['b. OhneCorrect', 'd. Falsch | hinweis | ctx', 'l. 1'].join('\n');
    const result = parseText(input);
    expect(result.data).toBeNull();
    expect(result.errors.some(e => e.message.includes('corrects'))).toBe(true);
  });

  it('round-trips detail-only s. lines without failing validation', () => {
    const item: Item = {
      id: 'CH_001',
      theme: 'icd10',
      chapter: 'CH',
      level: 3,
      game: 's',
      base: { word: 'Basis', type: 'word', context: 'Zeile 1\nZeile 2', visual: {} },
      correct: [
        {
          entry: { word: 'Lösung', type: 'word' },
          spawnPosition: 0.5,
          spawnSpread: 0.05,
          speed: 0.9,
          points: 200,
          pattern: 'linear_inward',
          collectionOrder: 1,
          level: 2,
          context: 'Ctx',
          visual: {},
        },
      ],
      distractors: [],
      meta: {
        detail: 'Nur Detail ohne Quelle',
        tags: ['tag1', 'tag2'],
        difficultyScaling: { speedMultiplierPerReplay: 1.1, colorContrastFade: false },
      },
    };

    const serialized = itemToText(item, 'CH');
    const parsed = parseText(serialized);
    expect(parsed.errors).toEqual([]);
    expect(parsed.data).toHaveLength(1);
    expect(parsed.data![0]).toMatchObject({
      cid: 'CH',
      rid: 'CH_001',
      base: 'Basis',
      baseContext: 'Zeile 1\nZeile 2',
      level: 3,
      game: 's',
      source: undefined,
      detail: 'Nur Detail ohne Quelle',
      tags: ['tag1', 'tag2'],
    });
  });
});
