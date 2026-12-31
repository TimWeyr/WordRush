import { Particle } from '@/entities/Particle';
import type { Vector2 } from '@/types/game.types';

export const PRAISE = [
  'Super gelernt!', 'Besser!', 'Schlaumeier!', 'Endlich gewusst!', 'Gut gewusst!',
  'Klüger geworden!', 'Jetzt sitzt es!', 'Gut gemerkt!', 'Stark!', 'Na also!',
];
const GOLD = ['#ffd76a', '#fff3c4', '#ffb84d', '#ffffff'];
let last = -1;

/** Never the same word twice in a row. */
function nextPraise(): string {
  const step = 1 + Math.floor(Math.random() * (PRAISE.length - 1));
  last = last < 0 ? Math.floor(Math.random() * PRAISE.length) : (last + step) % PRAISE.length;
  return PRAISE[last];
}

/** Golden star burst and a word of praise for a word that went wrong last time. */
export function createPraise(position: Vector2): Particle[] {
  const particles = [0, 1].map(i => new Particle({
    position, velocity: { x: 0, y: 0 }, color: GOLD[i], size: 6, lifetime: 0.55 + i * 0.25, shape: 'ring', growth: 210 - i * 70,
  }));
  for (let i = 0; i < 40; i++) {
    const angle = i * Math.PI / 20;
    // Five long rays make a star instead of a round cloud.
    const reach = i % 8 === 0 ? 330 : 130 + Math.random() * 90;
    particles.push(new Particle({
      position, velocity: { x: Math.cos(angle) * reach, y: Math.sin(angle) * reach },
      color: GOLD[i % GOLD.length], size: i % 8 === 0 ? 3.4 : 2, lifetime: 0.6 + Math.random() * 0.4, friction: 0.95,
    }));
  }
  particles.push(new Particle({
    position: { x: position.x, y: Math.max(110, position.y) }, velocity: { x: 0, y: -22 },
    color: GOLD[0], size: 20, lifetime: 1.4, text: nextPraise(),
  }));
  return particles;
}

/** The outer rim flies off after the first of two shots. */
export function createRimShards(center: Vector2, rim: { width: number; height: number }): Particle[] {
  return Array.from({ length: 26 }, (_, i) => {
    const side = i % 2 ? 1 : -1;
    const along = Math.random() - 0.5;
    return new Particle({
      position: { x: center.x + along * rim.width, y: center.y + side * rim.height / 2 },
      velocity: { x: along * 260, y: side * (50 + Math.random() * 120) },
      color: i % 3 ? '#ffb066' : '#96caff', size: 1.2 + Math.random() * 1.6, lifetime: 0.35 + Math.random() * 0.35, friction: 0.95,
    });
  });
}
