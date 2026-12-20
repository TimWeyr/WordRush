import { CorrectObject } from '@/entities/CorrectObject';
import { DistractorObject } from '@/entities/DistractorObject';
import type { Renderer } from './Renderer';
import { describe, expect, it, vi } from 'vitest';
import { placeWord, WordLayer } from './WordLayer';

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

describe('word hints', () => {
  const pos = { x: 200, y: 130 };
  const entry = {
    entry: { word: 'Begriff', type: 'text' }, hp: 3, damage: 1, redirect: 'Korrektur',
    context: '', visual: {}, spawnPosition: 0.5, spawnSpread: 0, speed: 1,
    points: 100, collectionOrder: 2, pattern: 'linear_inward',
  };
  const ctx = { save() {}, restore() {} };
  const renderer = { getContext: () => ctx } as unknown as Renderer;

  it('hides order and remaining hits in shooter until an actual hit', () => {
    const layer = new WordLayer();
    const draw = vi.spyOn(layer, 'draw').mockImplementation(() => {});
    const solution = new CorrectObject(pos, entry, false, 1, 100);
    const decoy = new DistractorObject(pos, entry, false, 1, 100);
    solution.render(renderer, layer);
    expect(draw).toHaveBeenLastCalledWith(ctx, pos, 'Begriff', 1, 'neutral', 0, null);
    decoy.render(renderer, layer);
    expect(draw).toHaveBeenLastCalledWith(ctx, pos, 'Begriff', 1, 'neutral', 0, null);
    decoy.takeDamage(1);
    decoy.render(renderer, layer);
    expect(draw).toHaveBeenLastCalledWith(ctx, pos, 'Begriff', 1, 'neutral', 2, null);
    decoy.takeDamage(2);
    decoy.render(renderer, layer);
    expect(draw).toHaveBeenLastCalledWith(ctx, pos, '→ Korrektur', 1, 'redirect', 0, null);
  });

  it('keeps order and color hints in learning mode', () => {
    const layer = new WordLayer();
    const draw = vi.spyOn(layer, 'draw').mockImplementation(() => {});
    new CorrectObject(pos, entry, true, 1, 100, true).render(renderer, layer);
    expect(draw).toHaveBeenLastCalledWith(ctx, pos, '2. Begriff', 1, 'solution', 0, null);
    new DistractorObject(pos, entry, true, 1, 100, true).render(renderer, layer);
    expect(draw).toHaveBeenLastCalledWith(ctx, pos, 'Begriff', 1, 'decoy', 3, null);
  });
});
