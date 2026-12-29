// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { Ship } from '@/entities/Ship';

function follow(hz: number): number {
  const ship = new Ship({ x: 0, y: 0 }, {
    health: 10, maxHealth: 10, radius: 30, smoothFactor: 0.2, maxSpeed: 1, shotCooldown: 0,
  });
  ship.setTarget({ x: 100, y: 0 });
  for (let i = 0; i < hz / 10; i++) ship.update(1 / hz);
  return ship.position.x;
}

describe('ship steering', () => {
  it('covers the same distance in 100 ms at every refresh rate', () => {
    // Six 60 Hz frames with the original factor.
    const expected = 100 * (1 - 0.8 ** 6);
    for (const hz of [30, 60, 120, 240]) expect(follow(hz)).toBeCloseTo(expected, 6);
  });
});
