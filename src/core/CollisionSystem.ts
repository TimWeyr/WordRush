// Simple circle-based collision detection

import type { GameObject, Vector2 } from '@/types/game.types';

export interface CollisionPair {
  objA: GameObject;
  objB: GameObject;
}

/** Half the size of the hit zone in both directions. */
export function reach(target: Pick<GameObject, 'radius' | 'hitBox'>): { halfWidth: number; halfHeight: number } {
  const { hitBox, radius } = target;
  return hitBox ? { halfWidth: hitBox.width / 2, halfHeight: hitBox.height / 2 } : { halfWidth: radius, halfHeight: radius };
}

export class CollisionSystem {
  private overlapTolerance: number;

  constructor(overlapTolerance: number = 0.9) {
    this.overlapTolerance = overlapTolerance;
  }

  // Check all collisions between objects
  checkCollisions(objects: GameObject[]): CollisionPair[] {
    const pairs: CollisionPair[] = [];
    const active = objects.filter(obj => obj.active);

    for (let i = 0; i < active.length; i++) {
      for (let j = i + 1; j < active.length; j++) {
        if (this.isColliding(active[i], active[j])) {
          pairs.push({ objA: active[i], objB: active[j] });
        }
      }
    }

    return pairs;
  }

  /** The lowest label that a vertical shot touched in its last step. */
  firstShot<T extends GameObject>(shot: { position: Vector2; previousY: number; radius: number }, targets: readonly T[]): T | undefined {
    let hit: T | undefined;
    const top = Math.min(shot.position.y, shot.previousY) - shot.radius;
    const bottom = Math.max(shot.position.y, shot.previousY) + shot.radius;
    for (const target of targets) {
      const { halfWidth, halfHeight } = reach(target);
      if (Math.abs(target.position.x - shot.position.x) > halfWidth) continue;
      if (target.position.y + halfHeight < top || target.position.y - halfHeight > bottom) continue;
      if (!hit || target.position.y > hit.position.y) hit = target;
    }
    return hit;
  }

  // Circles, or a circle against the label of a word, with overlap tolerance
  private isColliding(a: GameObject, b: GameObject): boolean {
    if (a.hitBox && b.hitBox) return false;
    if (a.hitBox || b.hitBox) {
      const [word, other] = a.hitBox ? [a, b] : [b, a];
      const { halfWidth, halfHeight } = reach(word);
      const x = Math.max(0, Math.abs(word.position.x - other.position.x) - halfWidth);
      const y = Math.max(0, Math.abs(word.position.y - other.position.y) - halfHeight);
      return Math.hypot(x, y) < other.radius * this.overlapTolerance;
    }
    const dx = a.position.x - b.position.x;
    const dy = a.position.y - b.position.y;
    const distance = Math.sqrt(dx * dx + dy * dy);
    const minDistance = (a.radius + b.radius) * this.overlapTolerance;
    
    return distance < minDistance;
  }
}

