import { describe, expect, it } from 'vitest';
import type { Item } from '@/types/content.types';
import { MAX_CONTEXT_LENGTH, validateItems, validateSingleItem } from './editorValidation';

function makeValidItem(overrides: Partial<Item> = {}): Item {
  return {
    id: 'CH_001',
    theme: 'theme-1',
    chapter: 'ch-1',
    level: 1,
    published: true,
    base: {
      word: 'Depression',
      type: 'word',
      context: 'F32',
      visual: { color: '#4a90e2', variant: 'hexagon', pulsate: false, fontSize: 1 },
    },
    correct: [
      {
        entry: { word: 'Antriebslosigkeit', type: 'word' },
        spawnPosition: 0.5,
        spawnSpread: 0.05,
        speed: 0.9,
        points: 200,
        pattern: 'linear_inward',
        hp: 1,
        collectionOrder: 1,
        context: 'Hauptsymptom',
        visual: { color: '#4caf50', variant: 'circle', pulsate: false, fontSize: 1 },
      },
    ],
    distractors: [
      {
        entry: { word: 'Euphorie', type: 'word' },
        spawnPosition: 0.2,
        spawnSpread: 0.05,
        speed: 1.1,
        points: 100,
        damage: 10,
        behavior: 'seek_center',
        redirect: 'F30',
        hp: 1,
        context: 'Manie',
        visual: { color: '#f44336', variant: 'spike', pulsate: false, fontSize: 1 },
      },
      {
        entry: { word: 'Halluzination', type: 'word' },
        spawnPosition: 0.8,
        spawnSpread: 0.05,
        speed: 1.1,
        points: 100,
        damage: 10,
        behavior: 'seek_center',
        redirect: 'F20',
        hp: 1,
        context: 'Psychose',
        visual: { color: '#f44336', variant: 'spike', pulsate: false, fontSize: 1 },
      },
    ],
    meta: {
      source: '',
      detail: '',
      tags: [],
      difficultyScaling: {
        speedMultiplierPerReplay: 1.05,
        colorContrastFade: false,
      },
    },
    ...overrides,
  };
}

describe('editorValidation', () => {
  it('marks a complete, well-formed item as valid with zero issues', () => {
    const item = makeValidItem();
    const single = validateSingleItem(item);
    expect(single.hasErrors).toBe(false);
    expect(single.issues).toEqual([]);

    const summary = validateItems([item]);
    expect(summary.validCount).toBe(1);
    expect(summary.errorCount).toBe(0);
    expect(summary.warningCount).toBe(0);
    expect(summary.issues).toEqual([]);
  });

  it('flags duplicate IDs as errors and does NOT count them as valid', () => {
    const a = makeValidItem({ id: 'DUP_001' });
    const b = makeValidItem({ id: 'DUP_001' });
    const summary = validateItems([a, b]);

    expect(summary.validCount).toBe(0);
    expect(summary.errorCount).toBe(1);
    expect(summary.issues[0]).toMatchObject({
      type: 'error',
      itemId: 'DUP_001',
    });
  });

  it('detects missing id, base word, empty corrects, and missing entry words', () => {
    const broken = makeValidItem({
      id: '  ',
      base: { word: '   ', type: 'word', visual: { color: '' } },
      correct: [],
      distractors: [
        {
          entry: { word: '', type: 'word' },
          spawnPosition: 0.5,
          spawnSpread: 0.05,
          speed: 1,
          points: 100,
          damage: 10,
          behavior: 'seek_center',
          redirect: '',
          hp: 1,
          context: '',
          visual: { color: '#f44336' },
        },
      ],
    });

    const summary = validateItems([broken]);
    expect(summary.validCount).toBe(0);
    expect(summary.errorCount).toBe(4); // id, base word, empty corrects, distractor #1 word
    expect(summary.warningCount).toBe(2); // < 2 distractors, missing base color
  });

  it('warns on overly long context on base, correct, and distractor without crashing on undefined', () => {
    const longText = 'x'.repeat(MAX_CONTEXT_LENGTH + 5);
    const item = makeValidItem({
      base: { word: 'Basis', type: 'word', context: longText, visual: { color: '#fff' } },
      correct: [
        {
          ...makeValidItem().correct[0],
          context: longText,
        },
      ],
      distractors: [
        { ...makeValidItem().distractors[0], context: longText },
        { ...makeValidItem().distractors[1], context: undefined as unknown as string },
      ],
    });

    const result = validateSingleItem(item);
    expect(result.hasErrors).toBe(false);
    expect(result.issues.filter(i => i.message.includes('Kontext zu lang'))).toHaveLength(3);
  });

  it('detects duplicate words trimmed & case-insensitively and lists errors before warnings', () => {
    const itemWithWarning = makeValidItem({
      id: 'WARN_001',
      base: { word: '  Angst ', type: 'word', context: '', visual: { color: '#fff' } },
      correct: [
        {
          ...makeValidItem().correct[0],
          entry: { word: 'angst', type: 'word' },
        },
      ],
    });
    const itemWithError = makeValidItem({
      id: 'ERR_001',
      base: { word: '', type: 'word', context: '', visual: { color: '#fff' } },
    });

    // Warning item comes first in input, yet errors must still come first in output
    const summary = validateItems([itemWithWarning, itemWithError]);
    expect(summary.errorCount).toBe(1);
    expect(summary.warningCount).toBe(1);
    expect(summary.issues[0].type).toBe('error');
    expect(summary.issues[0].itemId).toBe('ERR_001');
    expect(summary.issues[1].type).toBe('warning');
    expect(summary.issues[1].itemId).toBe('WARN_001');
    expect(summary.issues[1].message).toContain('Doppelte Wörter');
  });
});
