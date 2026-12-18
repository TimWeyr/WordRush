import { describe, expect, it } from 'vitest';
import { contrastRatio, familyFrom, isWarmer, paintPrimary, sameColor, sameGradient } from './colorStudio';

describe('colorStudio', () => {
  it('treats short and long hex as the same color', () => {
    expect(sameColor('#fff', '#ffffff')).toBe(true);
    expect(sameColor('#abc', '#aabbcc')).toBe(true);
  });

  it('rates white on black as strong contrast and white on white as none', () => {
    expect(contrastRatio('#ffffff', '#000000')).toBeGreaterThan(20);
    expect(contrastRatio('#ffffff', '#ffffff')).toBeCloseTo(1, 5);
  });

  it('keeps a custom accent when primary moves, and moves a family accent with it', () => {
    const start = {
      colorPrimary: '#2255aa',
      colorAccent: familyFrom('#2255aa').accent,
      backgroundGradient: [...familyFrom('#2255aa').sky],
      laserColor: '#ff00aa',
    };
    const moved = paintPrimary(start, '#228855');
    expect(sameColor(moved.colorAccent, familyFrom('#228855').accent)).toBe(true);
    expect(sameGradient(moved.backgroundGradient, familyFrom('#228855').sky)).toBe(true);
    expect(moved.laserColor).toBe('#ff00aa');
  });

  it('calls orange warmer than blue', () => {
    expect(isWarmer('#ff8800', '#2266ff')).toBe(true);
    expect(isWarmer('#2266ff', '#ff8800')).toBe(false);
  });
});
