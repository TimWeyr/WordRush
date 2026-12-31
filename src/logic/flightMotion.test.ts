// @vitest-environment happy-dom
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, it, expect, vi } from 'vitest';
import { FlightOptions } from '@/components/FlightOptions';
import { GAMEPLAY_PRESETS, flightLevel, resolveGameplaySettings } from '@/config/gameplayPresets';
import { FlightMotion } from '@/effects/FlightMotion';
import { Starfield } from '@/effects/Starfield';
import { Renderer } from '@/core/Renderer';
import { localProgressProvider } from '@/infra/providers/LocalProgressProvider';
import type { GameplaySettings } from '@/types/progress.types';

describe('flight preferences', () => {
  it('respects legacy values, validates overrides and keeps zen still', () => {
    const off = resolveGameplaySettings({ animationIntensity: 0 });
    for (const mode of ['lernmodus', 'shooter'] as const) expect(flightLevel(off, mode)).toBe(0);
    const saved = resolveGameplaySettings({ flightIntensity: { shooter: 11, lernmodus: 0 } });
    expect(flightLevel(saved, 'lernmodus')).toBe(0);
    expect(flightLevel(saved, 'shooter')).toBe(7);
    expect(flightLevel({ ...saved, ...GAMEPLAY_PRESETS.hard }, 'lernmodus')).toBe(0);
    expect(flightLevel({ ...saved, preset: 'zen', flightIntensity: { shooter: 10 } }, 'shooter')).toBe(0);
  });

  it('edits every mode, restores only the paused mode and preserves difficulty in storage', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    const node = document.createElement('div');
    const root = createRoot(node);
    let settings = resolveGameplaySettings();
    const onChange = (next: GameplaySettings) => { settings = next; };
    const controls = () => [...node.querySelectorAll('input')];
    const set = (index: number, value: string) => {
      const input = controls()[index];
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, value);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    };
    try {
      await act(() => root.render(createElement(FlightOptions, { settings, onChange })));
      expect(controls().map(c => c.value)).toEqual(['3', '7', '7']);
      await act(() => set(0, '0'));
      await act(() => root.render(createElement(FlightOptions, { settings, onChange })));
      await act(() => set(1, '10'));
      const ui = await localProgressProvider.getUISettings();
      await localProgressProvider.saveUISettings({ ...ui, gameplaySettings: settings });
      settings = (await localProgressProvider.getUISettings()).gameplaySettings;
      expect(settings).toMatchObject({ preset: 'medium', flightIntensity: { lernmodus: 0, shooter: 10 } });
      await act(() => root.render(createElement(FlightOptions, { settings, onChange, mode: 'shooter' })));
      expect(controls().map(c => c.value)).toEqual(['10']);
      await act(() => node.querySelector('button')!.click());
      expect(flightLevel(settings, 'shooter')).toBe(7);
      expect(flightLevel(settings, 'lernmodus')).toBe(0);
    } finally {
      await act(() => root.unmount());
      localStorage.removeItem('wf_ui_settings');
      vi.unstubAllGlobals();
    }
  });
});

describe('flight motion', () => {
  it('banks briefly, eases back and reacts to a hit, a streak and a perfect round', () => {
    const motion = new FlightMotion();
    motion.setLevel(7);
    const tick = (x: number, streak = 0) => motion.update(1 / 60, x, 390, streak, false);
    tick(195);
    tick(290);
    expect(motion.bank).toBeGreaterThan(0);
    for (let i = 0; i < 80; i++) tick(290);
    expect(motion.pan).toBeGreaterThan(0);
    expect(motion.bank).toBeCloseTo(0, 4);
    const cruise = motion.speed;
    motion.hit();
    tick(290);
    expect(motion.speed).toBeGreaterThan(cruise);
    for (let i = 0; i < 80; i++) tick(290, 5);
    expect(motion.speed).toBeGreaterThan(cruise * 1.5);
    motion.nextRound(true);
    tick(290, 5);
    expect(motion.speed).toBeGreaterThan(cruise * 2);
    motion.setLevel(0);
    const distance = motion.distance;
    tick(0, 5);
    expect(motion).toMatchObject({ distance, time: 0, pan: 0, bank: 0, speed: 0 });
  });

  it('draws finite positions at mobile and desktop sizes and never changes the collision point', () => {
    const canvas = document.createElement('canvas');
    const gradient = { addColorStop: vi.fn() };
    let balance = 0;
    const rects = vi.fn();
    const ctx = { canvas, save: () => balance++, restore: () => balance--,
      fillRect: rects, createLinearGradient: () => gradient, createRadialGradient: () => gradient };
    vi.spyOn(canvas, 'getContext').mockReturnValue(new Proxy(ctx, {
      get: (target, key) => Reflect.get(target, key) ?? (() => undefined),
    }) as unknown as CanvasRenderingContext2D);
    const renderer = new Renderer(canvas);
    const motion = new FlightMotion();
    motion.setLevel(10);
    const ship = Object.freeze({ x: 180, y: 460 });
    const stars = new Starfield(320, 640);
    for (const [width, height, elapsed] of [[320, 640, 18.5], [1440, 900, 102], [844, 390, 1]]) {
      renderer.resize(width, height);
      stars.resize(width, height);
      motion.update(elapsed, ship.x, width, 2, false);
      stars.render(renderer, motion, '#88deff');
      renderer.getContext().save();
      motion.paintThrust(renderer.getContext(), ship, 30, '#88deff');
      renderer.getContext().restore();
      expect(balance).toBe(0);
      expect(rects.mock.calls.every(args => args.every(Number.isFinite))).toBe(true);
      expect(rects.mock.calls.length).toBeGreaterThan(50);
      expect(rects.mock.calls.length).toBeLessThan(210);
      rects.mockClear();
    }
  });
});
