import { describe, expect, it } from 'vitest';
import { setByPath } from './setByPath';

describe('setByPath', () => {
  it('copies only the path that changes and preserves sibling references', () => {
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

  it('returns root unchanged on empty path', () => {
    const item = { id: 'r1' };
    expect(setByPath(item, '', 'x')).toBe(item);
  });

  it('updates top-level fields immutably', () => {
    const item = { id: 'r1', level: 1 };
    const next = setByPath(item, 'level', 3);
    expect(next.level).toBe(3);
    expect(item.level).toBe(1);
    expect(next).not.toBe(item);
  });

  it('creates missing intermediate objects safely', () => {
    const item: { meta?: { tags?: string[] } } = {};
    const next = setByPath(item, 'meta.tags[0]', 'neuro');
    expect(next.meta?.tags?.[0]).toBe('neuro');
    expect(item.meta).toBeUndefined();
  });

  it('blocks prototype pollution paths (__proto__, constructor, prototype)', () => {
    const base = { a: 1 };
    const protoBefore = Object.getOwnPropertyDescriptor(Object.prototype, 'polluted');

    expect(setByPath(base, '__proto__.polluted', true)).toBe(base);
    expect(setByPath(base, 'constructor.prototype.polluted', true)).toBe(base);
    expect(setByPath(base, 'a.prototype.polluted', true)).toBe(base);

    expect(Object.getOwnPropertyDescriptor(Object.prototype, 'polluted')).toBe(protoBefore);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it('ignores out-of-bounds negative or absurdly large array indices', () => {
    const item = { list: ['a'] };
    expect(setByPath(item, 'list[20000]', 'boom')).toBe(item);
    expect(item.list).toEqual(['a']);
  });
});
