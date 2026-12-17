import { describe, expect, it } from 'vitest';
import { placeWord } from './WordLayer';

describe('label layout', () => {
  it('keeps long words on a phone without changing the target', () => {
    const pos = { x: 373, y: 80 };
    const box = placeWord(pos, 640, 34, 390, []);
    expect(box.x + box.width / 2).toBe(385);
    expect(box.x - box.width / 2).toBe(5);
    expect(pos).toEqual({ x: 373, y: 80 });
  });
  it('separates a close double wave but leaves adjacent lanes alone', () => {
    const first = placeWord({ x: 115, y: 134 }, 190, 36, 390, []);
    const next = placeWord({ x: 115, y: 100 }, 160, 36, 390, [first]);
    expect(first.y - next.y).toBe(39);
    expect(placeWord({ x: 310, y: 131 }, 145, 36, 390, [first]).y).toBe(131);
  });
});
