// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { clientToCanvas, syncCanvasCssSize } from '@/core/canvasSurface';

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
