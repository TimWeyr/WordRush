import type { ChapterConfig, Item } from '@/types/content.types';
import type { Vector2 } from '@/types/game.types';
import type { Renderer } from '@/core/Renderer';
import { Particle } from '@/entities/Particle';

const styles = {
  forge: { color: '#ff7950', haze: '#f14d29', second: '#425f9b' },
  orbit: { color: '#52e7ff', haze: '#2084f5', second: '#7242da' },
  magic: { color: '#ffcd73', haze: '#993cff', second: '#15ccb0' },
  focus: { color: '#63f9d1', haze: '#13b39c', second: '#5366fb' },
};
export type Scene = keyof typeof styles;
export function sceneFor(item: Item, chapter?: ChapterConfig, fallback?: string): Scene | undefined {
  const name = item.meta.tags?.find(tag => tag.startsWith('scene:'))?.slice(6)
    ?? chapter?.particleEffect ?? fallback;
  if (name && Object.hasOwnProperty.call(styles, name)) return name as Scene;
  return undefined;
}
export function beamColor(scene?: Scene): string | undefined {
  return scene && styles[scene].color;
}

/** One dim, cached cloud layer, independent from the aim and collision coordinates. */
const layers = new WeakMap<HTMLCanvasElement, { scene: Scene; layer: HTMLCanvasElement }>();
export function paintAtmosphere(ctx: CanvasRenderingContext2D, scene: Scene, time: number, ship: Vector2): void {
  const { width, height } = ctx.canvas;
  if (!width || !height) return;
  let cache = layers.get(ctx.canvas);
  if (!cache || cache.scene !== scene) {
    const layer = document.createElement('canvas');
    layer.width = 360;
    layer.height = 480;
    const g = layer.getContext('2d');
    if (!g) return;
    const { haze, second } = styles[scene];
    for (let i = 0; i < 38; i++) {
      const t = i / 37;
      const x = t * 420 - 25;
      const y = 365 - t * 254 + Math.cos(i * 2.71) * 47 + Math.sin(i * .49) * 42;
      const gradient = g.createRadialGradient(x, y, 0, x, y, 54 + 43 * Math.cos(i * 3.8));
      const color = i % 4 === 1 ? second : haze;
      gradient.addColorStop(0, color + '80');
      gradient.addColorStop(1, color + '00');
      g.fillStyle = gradient;
      g.fillRect(0, 0, 360, 480);
    }
    cache = { scene, layer };
    layers.set(ctx.canvas, cache);
  }
  ctx.save();
  const drift = time > 0 ? Math.sin(time * .21) * .049 - (ship.x / width - .5) * .046 : 0;
  ctx.globalCompositeOperation = 'screen';
  ctx.globalAlpha = .47;
  ctx.drawImage(cache.layer, width * (drift - .08), height * (-.09 + .078 * Math.sin(time * .15)),
    width * 1.16, height * 1.18);
  const phase = (time + 6.8) % 9;
  if (time > 0 && phase < .86) {
    const progress = phase / .86;
    const x = width * (1.05 - 1.2 * progress), y = height * (.08 + .32 * progress);
    const length = Math.min(154, width * .27);
    const gradient = ctx.createLinearGradient(x, y, x + length, y - length / 2);
    gradient.addColorStop(0, '#f4ffff');
    gradient.addColorStop(1, styles[scene].color + '00');
    ctx.globalAlpha = .78 * Math.sin(progress * Math.PI);
    ctx.strokeStyle = gradient;
    ctx.lineWidth = 1.7;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + length, y - length / 2);
    ctx.stroke();
  }
  ctx.restore();
}

/** One short, purely visual particle per successful hit. It uses the game's particle lifecycle. */
export class AccentBurst extends Particle {
  constructor(position: Vector2, private readonly scene: Scene) {
    super({ position, velocity: { x: 0, y: 0 }, color: styles[scene].color, size: 1, lifetime: .52 });
  }
  override render(renderer: Renderer): void {
    const ctx = renderer.getContext();
    const t = 1 - this.lifetime / this.maxLifetime;
    const radius = 8 + 50 * (1 - (1 - t) ** 2);
    ctx.save();
    ctx.translate(this.position.x, this.position.y);
    ctx.globalAlpha = (1 - t) ** 2;
    ctx.strokeStyle = this.color;
    ctx.lineWidth = 1.6;
    if (this.scene === 'magic') {
      ctx.rotate(t * 1.8);
      for (let i = 0; i < 6; i++) {
        ctx.rotate(Math.PI / 3);
        ctx.beginPath();
        ctx.ellipse(radius * .35, 0, radius * .62, radius * .25, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
    } else if (this.scene === 'forge') {
      ctx.beginPath();
      for (let i = 0; i < 12; i++) {
        ctx.rotate(Math.PI / 6);
        ctx.moveTo(radius * .73, 0);
        ctx.lineTo(radius * (i % 2 ? 1.35 : .97), 0);
      }
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.arc(0, 0, radius, 0, 2 * Math.PI);
      ctx.stroke();
    }
    ctx.restore();
  }
}
