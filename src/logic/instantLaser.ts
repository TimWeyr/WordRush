import { reach } from '@/core/CollisionSystem';

/** Earn a hitscan laser with 100 standard-equivalent points. Two errors drain a full charge. */
export const LASER_THRESHOLD = 100;
export const LASER_ERROR_COST = 50;
export interface LaserUpgrade { charge: number; active: boolean }
export const initialLaserUpgrade: LaserUpgrade = { charge: 0, active: false };

export function applyLaserCredit(state: LaserUpgrade, points: number, learning: boolean): LaserUpgrade {
  if (points <= 0) return state;
  const charge = Math.min(LASER_THRESHOLD, state.charge + points * (learning ? 10 : 1));
  return { charge, active: state.active || charge >= LASER_THRESHOLD };
}

export function applyLaserError(state: LaserUpgrade): LaserUpgrade {
  const charge = Math.max(0, state.charge - LASER_ERROR_COST);
  return { charge, active: state.active && charge > 0 };
}

type RayTarget = { position: { x: number; y: number }; radius: number; hitBox?: { width: number; height: number } };

/** First word intersected by a vertical forward ray, never a target behind the ship. */
export function firstLaserTarget<T extends RayTarget>(origin: { x: number; y: number }, targets: readonly T[]): { target: T; y: number } | undefined {
  let nearest: { target: T; y: number } | undefined;
  for (const target of targets) {
    if (target.position.y >= origin.y || target.position.y + reach(target).halfHeight < 0) continue;
    const dx = Math.abs(target.position.x - origin.x);
    const { halfWidth, halfHeight } = reach(target);
    if (dx > halfWidth) continue;
    const y = Math.min(origin.y, target.position.y
      + (target.hitBox ? halfHeight : Math.sqrt(target.radius ** 2 - dx ** 2)));
    if (!nearest || y > nearest.y) nearest = { target, y };
  }
  return nearest;
}
