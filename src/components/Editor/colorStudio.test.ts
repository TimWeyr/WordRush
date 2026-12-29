import { describe, expect, it } from 'vitest';
import { contrastRatio, familyFrom, fromHsl, isWarmer, paintPrimary, sameColor, sameGradient, warmth } from './colorStudio';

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

  it('calls orange warmer than blue, and treats white/gray/black as neutral', () => {
    expect(isWarmer('#ff8800', '#2266ff')).toBe(true);
    expect(isWarmer('#2266ff', '#ff8800')).toBe(false);
    expect(warmth('#ffffff')).toBeNull();
    expect(warmth('#000000')).toBeNull();
    expect(warmth('#808080')).toBeNull();
    expect(isWarmer('#ffffff', '#2266ff')).toBe(false);
  });

  it('clamps out-of-range lightness in fromHsl to valid 6-digit hex', () => {
    expect(fromHsl(210, 0.8, 1.5)).toMatch(/^#[0-9a-f]{6}$/);
    expect(fromHsl(210, 0.8, -0.5)).toMatch(/^#[0-9a-f]{6}$/);
    expect(fromHsl(Number.NaN, Number.NaN, Number.NaN)).toMatch(/^#[0-9a-f]{6}$/);
  });

  it('treats gradients with different stop counts as distinct', () => {
    expect(sameGradient(['#111111', '#222222'], ['#111111', '#222222', '#222222'])).toBe(false);
    expect(sameGradient(['#111', '#222'], ['#111111', '#222222'])).toBe(true);
  });

  it('does not clobber sibling colors on incomplete hex and preserves inherited laserColor', () => {
    const parent = {
      colorPrimary: '#2255aa',
      colorAccent: '#5588dd',
      backgroundGradient: ['#102030', '#050a10'],
      laserColor: '#00ffaa',
    };
    const theme = {
      colorPrimary: '#2255aa',
      colorAccent: '#5588dd',
      backgroundGradient: ['#102030', '#050a10'],
      laserColor: undefined,
    };

    const typing = paintPrimary(theme, '#22', parent);
    expect(typing.colorAccent).toBe('#5588dd');
    expect(typing.backgroundGradient).toEqual(['#102030', '#050a10']);

    const painted = paintPrimary(theme, '#228855', parent);
    expect(painted.laserColor).toBeUndefined();
  });
});
