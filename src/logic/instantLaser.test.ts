import { describe, expect, it } from 'vitest';
import { applyLaserCredit, applyLaserError, firstLaserTarget, initialLaserUpgrade } from './instantLaser';

describe('earned laser', () => {
  it('unlocks only at 100 standard-equivalent points', () => {
    const charged = applyLaserCredit(initialLaserUpgrade, 99, false);
    expect(charged).toEqual({ charge: 99, active: false });
    expect(applyLaserCredit(charged, 1, false)).toEqual({ charge: 100, active: true });
    expect(applyLaserCredit(initialLaserUpgrade, 10, true)).toEqual({ charge: 100, active: true });
  });
  it('weakens after one mistake, deactivates after two, and recharges', () => {
    const full = applyLaserCredit(initialLaserUpgrade, 100, false);
    const weak = applyLaserError(full);
    expect(weak).toEqual({ charge: 50, active: true });
    expect(applyLaserCredit(weak, 10, false)).toEqual({ charge: 60, active: true });
    const empty = applyLaserError(weak);
    expect(empty).toEqual({ charge: 0, active: false });
    expect(applyLaserCredit(empty, 50, false).active).toBe(false);
  });
  it('hits only the nearest object on the vertical ray', () => {
    const far = { position: { x: 50, y: 30 }, radius: 5 };
    const near = { position: { x: 53, y: 70 }, radius: 5 };
    const off = { position: { x: 80, y: 90 }, radius: 5 };
    const behind = { position: { x: 50, y: 110 }, radius: 5 };
    expect(firstLaserTarget({ x: 50, y: 100 }, [far, near, off, behind])).toEqual({ target: near, y: 74 });
    expect(firstLaserTarget({ x: 50, y: 100 }, [off, behind])).toBeUndefined();
  });
});
