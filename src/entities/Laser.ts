// Laser projectile fired by Ship

import { GameObject } from './GameObject';
import type { Vector2 } from '@/types/game.types';
import type { Renderer } from '@/core/Renderer';

export class Laser extends GameObject {
  direction: Vector2;
  speed: number;
  lifetime: number;
  age: number;
  color: string;

  constructor(position: Vector2, direction: Vector2, speed: number, color: string = '#4a90e2') {
    super(position, 5); // Small radius for laser
    
    this.direction = { ...direction };
    this.speed = speed;
    this.lifetime = 3; // 3 seconds max lifetime
    this.age = 0;
    this.color = color;
    
    // Normalize direction and set velocity
    const length = Math.sqrt(direction.x * direction.x + direction.y * direction.y);
    if (length > 0) {
      this.velocity.x = (direction.x / length) * speed;
      this.velocity.y = (direction.y / length) * speed;
    }
  }

  update(deltaTime: number): void {
    // Move laser
    this.position.x += this.velocity.x * deltaTime;
    this.position.y += this.velocity.y * deltaTime;
    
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
    ctx.translate(this.position.x, this.position.y);
    ctx.rotate(Math.atan2(this.velocity.y, this.velocity.x));
    const trail = ctx.createLinearGradient(-34, 0, 0, 0);
    trail.addColorStop(0, 'transparent');
    trail.addColorStop(0.7, this.color);
    trail.addColorStop(1, '#eaffff');
    ctx.fillStyle = trail;
    ctx.shadowBlur = 9;
    ctx.shadowColor = this.color;
    ctx.fillRect(-34, -1.7, 34, 3.4);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(-13, -0.8, 14, 1.6);
    ctx.restore();
  }
}

