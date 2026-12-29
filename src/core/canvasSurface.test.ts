// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { clientToCanvas, densityFor, surfaceSize, syncCanvasCssSize } from '@/core/canvasSurface';

function canvas(cssWidth: number, cssHeight: number, bitmapWidth: number, bitmapHeight: number): HTMLCanvasElement {
  const element = document.createElement('canvas');
  element.width = bitmapWidth;
  element.height = bitmapHeight;
  element.getBoundingClientRect = () => ({
    width: cssWidth,
    height: cssHeight,
    left: 10,
    top: 20,
    right: 10 + cssWidth,
    bottom: 20 + cssHeight,
    x: 10,
    y: 20,
    toJSON: () => ({}),
  });
  return element;
}

describe('canvas surface', () => {
  it('maps a click through the bitmap when the css box and the buffer differ', () => {
    const element = canvas(200, 100, 400, 200);
    expect(clientToCanvas(element, 110, 70)).toEqual({ x: 200, y: 100 });
  });

  it('follows the css box and ignores a hidden canvas', () => {
    const element = canvas(320.4, 180.2, 100, 100);
    expect(syncCanvasCssSize(element)).toEqual({ width: 320, height: 180, changed: true });
    expect(element.width).toBe(320);
    expect(syncCanvasCssSize(element).changed).toBe(false);

    const hidden = canvas(0, 0, 50, 40);
    expect(syncCanvasCssSize(hidden)).toEqual({ width: 50, height: 40, changed: false });
  });
});

describe('dense surface', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('adds device pixels but keeps size, drawing scale and clicks in css pixels', () => {
    vi.stubGlobal('devicePixelRatio', 3);
    const element = canvas(390, 844, 1, 1);
    const setTransform = vi.fn();
    vi.spyOn(element, 'getContext').mockReturnValue({ setTransform } as unknown as CanvasRenderingContext2D);
    expect(syncCanvasCssSize(element)).toEqual({ width: 390, height: 844, changed: true });
    expect([element.width, element.height]).toEqual([780, 1688]);
    expect(setTransform).toHaveBeenCalledWith(2, 0, 0, 2, 0, 0);
    expect(surfaceSize(element)).toMatchObject({ width: 390, height: 844 });
    expect(clientToCanvas(element, 110, 70)).toEqual({ x: 100, y: 50 });
    expect(syncCanvasCssSize(element).changed).toBe(false);
    vi.stubGlobal('devicePixelRatio', 1);
    expect(syncCanvasCssSize(element).changed).toBe(true);
    expect(element.width).toBe(390);
  });

  it('limits the bitmap on a large dense monitor and never goes below css pixels', () => {
    vi.stubGlobal('devicePixelRatio', 2);
    const ratio = densityFor(2560, 1440);
    expect(ratio).toBeGreaterThan(1);
    expect(2560 * 1440 * ratio ** 2).toBeLessThanOrEqual(6_000_001);
    expect(densityFor(3840, 2160)).toBe(1);
  });
});
