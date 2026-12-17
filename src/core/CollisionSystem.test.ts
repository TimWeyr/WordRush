import { describe, expect, it } from 'vitest';
import { CollisionSystem } from '@/core/CollisionSystem';
import type { GameObject } from '@/types/game.types';

function body(x: number, active = true): GameObject {
  return {
    id: `body-${x}`,
    position: { x, y: 0 },
    velocity: { x: 0, y: 0 },
    radius: 10,
    active,
    spawnTime: 0,
  };
}

describe('CollisionSystem', () => {
  const system = new CollisionSystem(0.9);

  it('hits when two radii of 10 are 17.99 apart and misses at 18', () => {
    expect(system.checkCollisions([body(0), body(17.99)])).toHaveLength(1);
    expect(system.checkCollisions([body(0), body(18)])).toHaveLength(0);
  });

  it('ignores an inactive body', () => {
    expect(system.checkCollisions([body(0), body(0, false)])).toHaveLength(0);
  });
});
