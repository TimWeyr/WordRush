import { describe, expect, it } from 'vitest';
import { skyStyle } from '@/effects/universes';
import { ballFaces } from '@/effects/universes/football';

describe('universe styles', () => {
  it('gives football its own sky and star and leaves unknown universes plain', () => {
    const football = skyStyle('fussball');
    expect(football.paintSky).toBeDefined();
    expect(football.paintStar).toBeDefined();
    expect(skyStyle('psychiatrie').paintSky).toBeDefined();
    expect(skyStyle('psychiatrie_themen')).toBe(skyStyle('psychiatrie'));
    const plain = skyStyle('englisch');
    expect(plain.paintSky).toBeUndefined();
    expect(plain.paintStar).toBeUndefined();
    expect(skyStyle('toString')).toBe(plain);
  });

  it('builds the ball from 12 pentagons and 20 hexagons', () => {
    const faces = ballFaces();
    expect(faces.filter(face => face.pentagon)).toHaveLength(12);
    expect(faces.filter(face => !face.pentagon)).toHaveLength(20);
    for (const { normal } of faces) expect(Math.hypot(...normal)).toBeCloseTo(1, 10);
  });
});
