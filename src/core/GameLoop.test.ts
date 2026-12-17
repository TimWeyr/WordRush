// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GameLoop } from '@/core/GameLoop';

describe('GameLoop', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    Object.defineProperty(document, 'hidden', { configurable: true, value: false });
  });

  it('pauses while the tab is hidden and does not catch up the missed time', () => {
    let hidden = false;
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
      frames.push(callback);
      return frames.length;
    });
    vi.stubGlobal('cancelAnimationFrame', () => undefined);

    const updates: number[] = [];
    const loop = new GameLoop(delta => { updates.push(delta); }, () => undefined);
    loop.start();
    expect(updates).toHaveLength(1);

    hidden = true;
    document.dispatchEvent(new Event('visibilitychange'));
    const queued = frames.length;
    if (queued > 0) frames[queued - 1](performance.now() + 5000);
    expect(updates).toHaveLength(1);

    hidden = false;
    const before = performance.now();
    document.dispatchEvent(new Event('visibilitychange'));
    expect(frames.length).toBeGreaterThan(queued);
    frames[frames.length - 1](before + 20);
    expect(updates).toHaveLength(2);
    expect(updates[1]).toBeLessThan(0.05);
    loop.stop();
    expect(loop.isRunning()).toBe(false);
  });
});
