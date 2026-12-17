import { describe, expect, it } from 'vitest';
import { GalaxyCamera } from '@/logic/GalaxyCamera';

describe('GalaxyCamera', () => {
  it('keeps the same pan offset when the canvas changes size', () => {
    const camera = new GalaxyCamera(800, 600);
    camera.pan(30, -10);
    const offsetX = camera.screenToWorld({ x: 400, y: 300 }).x - 400;
    const offsetY = camera.screenToWorld({ x: 400, y: 300 }).y - 300;

    camera.resizeScreen(1000, 700);
    const next = camera.screenToWorld({ x: 500, y: 350 });

    expect(next.x - 500).toBeCloseTo(offsetX);
    expect(next.y - 350).toBeCloseTo(offsetY);
  });
});
