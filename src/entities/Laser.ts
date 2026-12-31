// Laser projectile fired by Ship

import { surfaceRatio } from '@/core/canvasSurface';
import { GameObject } from './GameObject';
import type { Vector2 } from '@/types/game.types';
import type { Renderer } from '@/core/Renderer';

export class Laser extends GameObject {
  direction: Vector2;
  speed: number;
  lifetime: number;
  /** Height before the last step, so that a fast shot never jumps over a word. */
  previousY: number;
  color: string;

  constructor(position: Vector2, direction: Vector2, speed: number, color: string = '#4a90e2', readonly beam?: { endX?: number; endY: number; strength: number }) {
    super(position, 5); // Small radius for laser
    
    this.direction = { ...direction };
    this.speed = speed;
    this.lifetime = beam ? 0.16 : 3; // 3 seconds max lifetime
    this.previousY = position.y;
    this.color = color;
    
    // Normalize direction and set velocity
    const length = Math.sqrt(direction.x * direction.x + direction.y * direction.y);
    if (length > 0) {
      this.velocity.x = (direction.x / length) * speed;
      this.velocity.y = (direction.y / length) * speed;
    }
  }

  /** The near end of a beam stays on the ship. A hit keeps its far end, a miss moves along with the ship. */
  follow(ship: Vector2): void {
    if (!this.beam) return;
    this.position.x = ship.x;
    this.position.y = ship.y;
  }

  update(deltaTime: number): void {
    // Move laser
    this.previousY = this.position.y;
    if (!this.beam) {
      this.position.x += this.velocity.x * deltaTime;
      this.position.y += this.velocity.y * deltaTime;
    }
    
    // Update age
    this.age += deltaTime;
    
    // Destroy if too old
    if (this.age >= this.lifetime) {
      this.destroy();
    }
  }

  render(renderer: Renderer): void {
    const ctx = renderer.getContext();
    ctx.save();
    if (this.beam) {
      const strength = this.beam.strength;
      ctx.globalAlpha = Math.max(0, 1 - this.age / this.lifetime);
      ctx.strokeStyle = this.color;
      ctx.shadowColor = this.color;
      ctx.shadowBlur = (12 + 14 * strength) * surfaceRatio(ctx.canvas);
      ctx.lineWidth = 2 + 5 * strength;
      ctx.beginPath();
      ctx.moveTo(this.position.x, this.position.y);
      ctx.lineTo(this.beam.endX ?? this.position.x, this.beam.endY);
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = '#eaffff';
      ctx.lineWidth = 1 + strength;
      ctx.stroke();
      ctx.restore();
      return;
    }
    ctx.translate(this.position.x, this.position.y);
    ctx.rotate(Math.atan2(this.velocity.y, this.velocity.x));
    const trail = ctx.createLinearGradient(-34, 0, 0, 0);
    trail.addColorStop(0, 'transparent');
    trail.addColorStop(0.7, this.color);
    trail.addColorStop(1, '#eaffff');
    ctx.fillStyle = trail;
    ctx.shadowBlur = 9 * surfaceRatio(ctx.canvas);
    ctx.shadowColor = this.color;
    ctx.fillRect(-34, -1.7, 34, 3.4);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(-13, -0.8, 14, 1.6);
    ctx.restore();
  }
}

