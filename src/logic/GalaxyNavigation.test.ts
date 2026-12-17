import { describe, expect, it } from 'vitest';
import type { Item } from '@/types/content.types';
import { calculateMoonPositionsAdaptive, calculateLevelRings, calculateItemPositions } from './GalaxyLayout';
import { GalaxyCamera } from './GalaxyCamera';
import { OrbitMotion } from './OrbitMotion';

function system(counts: number[], reverse = false) {
  const chapters = counts.map((_, i) => i ? 'F' + String(i - 1).padStart(2, '0') : 'Allgemein');
  const data = new Map(chapters.map((id, i) => [id, Array.from({length:counts[i]},
    (_, j) => ({ id:id + '-' + j, level:j + 1 } as Item))]));
  if (reverse) chapters.reverse();
  const config = Object.fromEntries(chapters.map(id => [id, {title:id, backgroundGradient:[], spawnRate:1}]));
  return { data, moons:calculateMoonPositionsAdaptive(config, 0, 0, data) };
}

describe('chapter positions', () => {
  const levels = [2, 10, 1, 3, 1, 2, 5, 5, 1, 1, 1];
  it('keeps the same clock positions even when chapters arrive in reverse order', () => {
    const {moons} = system(levels);
    expect(moons).toEqual(system(levels, true).moons);
    expect(moons[0].chapterId).toBe('Allgemein');
    expect(moons[0].angle).toBeCloseTo(-Math.PI / 2);
    expect(moons[1].chapterId).toBe('F00');
  });
  it('separates every pair of actual outer rings, including the wraparound pair', () => {
    for (const counts of [levels, [8,10,1,2,2,1,7,5,4,0,1], [1], [], Array(32).fill(13)]) {
      const {data, moons} = system(counts);
      const extents = moons.map(m => Math.max(0, ...calculateLevelRings(data.get(m.id)!, m.id, m.id).map(r => r.radius)));
      moons.forEach((m, i) => {
        expect(Math.hypot(m.x,m.y)).toBeGreaterThan(extents[i]+160);
        moons.slice(0,i).forEach((n,j) => {
          expect(Math.hypot(m.x-n.x,m.y-n.y)).toBeGreaterThan(extents[i]+extents[j]+40);
        });
      });
    }
  });
  it('keeps items on the ring that can be selected at high levels', () => {
    const items = system([40]).data.get('Allgemein')!;
    const rings = calculateLevelRings(items,'a','a');
    for (const p of calculateItemPositions(items,0,0)) {
      expect(Math.hypot(p.x,p.y)).toBeCloseTo(rings.find(r=>r.level===p.level)!.radius);
    }
  });
  it('keeps the anchor under the cursor after zoom', () => {
    const camera = new GalaxyCamera(1000,700);
    const anchor = {x: 145, y: 120};
    const before = camera.screenToWorld(anchor);
    camera.zoomBy(1.1,anchor.x,anchor.y);
    camera.setPositionImmediate(camera.targetX, camera.targetY, camera.targetZoom);
    const after = camera.screenToWorld(anchor);
    expect(after.x).toBeCloseTo(before.x);
    expect(after.y).toBeCloseTo(before.y);
  });
});

describe('orbit motion', () => {
  it('coasts after release, settles on a planet and wraps in either direction', () => {
    for (const fps of [30,60,120]) {
      const o = new OrbitMotion();
      o.drag(-0.4);
      o.release(-3,false);
      o.update(1/fps);
      expect(o.position).toBeLessThan(-0.4);
      for (let i=0; i<fps; i++) o.update(1/fps);
      expect(o.position).toBe(-1);
      expect(o.focus(8)).toBe(7);
      o.step(1,true);
      expect(o.focus(8)).toBe(0);
    }
  });
  it('combines wheel events but immediately yields to a new drag', () => {
    const o = new OrbitMotion();
    o.wheel(0.35,false);
    o.update(0.02);
    expect(o.position).toBeGreaterThan(0);
    expect(o.position).toBeLessThan(0.35);
    o.wheel(0.35,false);
    for(let i=0;i<60;i++) o.update(1/60);
    expect(o.position).toBe(1);
    o.step(1,false);
    o.drag(0.2);
    o.update(0.1);
    expect(o.position).toBe(0.2);
    o.release(7,true);
    expect(o.position).toBe(0);
  });
});
