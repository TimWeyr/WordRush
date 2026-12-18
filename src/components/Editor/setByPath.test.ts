import { describe, expect, it } from 'vitest';
import { setByPath } from './setByPath';

describe('setByPath', () => {
  it('copies only the path that changes', () => {
    const item = {
      id: 'r1',
      correct: [{ entry: { word: 'alt' }, context: 'bleibt' }],
      distractors: [{ entry: { word: 'falsch' } }],
    };

    const next = setByPath(item, 'correct[0].entry.word', 'neu');

    expect(next.correct[0].entry.word).toBe('neu');
    expect(next.correct[0].context).toBe('bleibt');
    expect(item.correct[0].entry.word).toBe('alt');
    expect(next.correct[0]).not.toBe(item.correct[0]);
    expect(next.correct[0].entry).not.toBe(item.correct[0].entry);
    expect(next.distractors).toBe(item.distractors);
    expect(next.id).toBe('r1');
  });
});
