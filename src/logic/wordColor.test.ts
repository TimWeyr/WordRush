// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest';
import { getContrast } from '@/utils/ColorContrast';
import { collectStars } from '@/infra/providers/starStore';
import type { FlightAction } from '@/logic/ShooterEngine';
import type { ChapterConfig, Item, Theme } from '@/types/content.types';
import { moonColors, normalHex, placeStars, wordColor, type Star } from './wordColor';

const round = (tags?: string[]) => ({ meta: { tags } }) as Item;
const chapter = (color?: string) => ({ backgroundGradient: color ? [color, '#000000'] : [] }) as unknown as ChapterConfig;

describe('word colors', () => {
  it('ignores stored colors unless the round vouches for them', () => {
    expect(wordColor(round(), { color: '#ffee00' }, '#40c0ff')).toBe('#40c0ff');
    expect(wordColor(round(['eigenfarbe']), { color: '#FFEE00' }, '#40c0ff')).toBe('#ffee00');
    expect(wordColor(round(['eigenfarbe']), {}, '#40c0ff')).toBe('#40c0ff');
    expect(wordColor(round(['eigenfarbe']), { color: 'rot' }, '#40c0ff')).toBe('#40c0ff');
  });

  it('keeps every color readable on the dark sky', () => {
    for (const color of ['#000000', '#1a237e', '#0000ff', '#4a0000', '#673ab7']) {
      expect(getContrast(wordColor(round(), {}, color), '#070d20')).toBeGreaterThanOrEqual(5);
    }
  });

  it('reads short and upper case colors', () => {
    expect(normalHex('#ABC')).toBe('#aabbcc');
    expect(normalHex('rgb(1,2,3)')).toBeUndefined();
  });

  it('spreads moons that share a color and leaves the others alone', () => {
    const colors = moonColors({ a: chapter('#673AB7'), b: chapter('#673ab7'), c: chapter('#673ab7'), d: chapter('#2196f3') });
    expect(colors.get('a')).toBe('#673ab7');
    expect(colors.get('d')).toBe('#2196f3');
    expect(new Set(colors.values()).size).toBe(4);
    const grey = moonColors({ a: chapter('#555555'), b: chapter('#555555'), c: chapter() });
    expect(new Set(grey.values()).size).toBe(3);
    for (const color of [...colors.values(), ...grey.values()]) expect(color).toMatch(/^#[0-9a-f]{6}$/);
  });
});

describe('the sky of stars', () => {
  beforeEach(() => localStorage.clear());
  const planets = new Map([['t', { chapters: { m: { title: 'Mond' } } } as unknown as Theme]]);
  const hit = (word: string, color = '#ffffff', chapterId = 'm') =>
    ({ word, star: { theme: 't', chapter: chapterId, color } }) as FlightAction;

  it('grows over several flights without counting a word twice', () => {
    const [first] = collectStars('p', 'u', [hit('Rot'), hit('Blau'), { word: 'Falsch' } as FlightAction], planets);
    expect(first).toMatchObject({ name: 'Mond', fresh: ['Rot', 'Blau'] });
    const [second] = collectStars('p', 'u', [hit('rot ', '#ff0000'), hit('Gelb')], planets);
    expect(second.fresh).toEqual(['Gelb']);
    expect(second.stars).toEqual([['Rot', '#ff0000'], ['Blau', '#ffffff'], ['Gelb', '#ffffff']]);
  });

  it('separates players and moons', () => {
    collectStars('p', 'u', [hit('Rot')], planets);
    expect(collectStars(undefined, 'u', [hit('Rot')], planets)[0].fresh).toEqual(['Rot']);
    const moons = collectStars('p', 'u', [hit('Rot'), hit('Rot', '#fff000', 'n')], planets);
    expect(moons.map(m => [m.name, m.fresh.length])).toEqual([['n', 1], ['Mond', 0]]);
  });

  it('survives broken storage', () => {
    localStorage.setItem('wf_stars', '{oops');
    expect(collectStars('p', 'u', [hit('Rot')], planets)[0].stars).toHaveLength(1);
    expect(collectStars('p', 'u', [], planets)).toEqual([]);
  });

  it('ties every star to an earlier one inside the circle', () => {
    const stars: Star[] = Array.from({ length: 60 }, (_, i) => ['Wort ' + i, '#ffffff']);
    placeStars(stars).forEach((p, i) => {
      expect(Math.hypot(p.x, p.y)).toBeLessThanOrEqual(1);
      if (i) expect(p.to).toBeLessThan(i);
      else expect(p.to).toBeUndefined();
    });
  });
});
