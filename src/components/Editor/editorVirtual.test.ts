import { describe, expect, it } from 'vitest';
import { estimateRoundHeight, findRowAt, prefixHeights, visibleRange } from './editorVirtual';

describe('editorVirtual', () => {
  it('returns -1 from findRowAt on empty starts array', () => {
    expect(findRowAt([], 0)).toBe(-1);
    expect(visibleRange([], 0, 100, 600, 200)).toEqual({ start: 0, end: 0, topPad: 0, bottomPad: 0 });
  });

  it('uses 3 + C + D rows in expanded mode and omits spacer on index 0', () => {
    expect(estimateRoundHeight(2, 3, 'expanded', false)).toBe((3 + 2 + 3) * 46);
    expect(estimateRoundHeight(2, 3, 'expanded', true)).toBe(12 + (3 + 2 + 3) * 46);
  });

  it('clamps stale scrollTop when the list shrinks after filtering', () => {
    const heights = [200, 200, 200];
    const { starts, total } = prefixHeights(heights);
    const range = visibleRange(starts, total, 50000, 600, 200);
    expect(range.start).toBe(0);
    expect(range.end).toBe(3);
    expect(range.topPad).toBe(0);
  });
});
