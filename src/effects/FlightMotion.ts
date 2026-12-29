import type { Vector2 } from '@/types/game.types';
import { HULL_SCALE } from '@/entities/Ship';
import { glow } from './DeepSpace';

const clamp = (v: number) => Math.max(-1, Math.min(1, v));

/** Session clock and camera. Never writes to ship coordinates or advances during a pause. */
export class FlightMotion {
  strength = 0;
  time = 0;
  distance = 0;
  pan = 0;
  bank = 0;
  speed = 0;
  private lastX?: number;
  private impulse = 0;
  private series = 0;
  private surge = 0;
  private elapsed = 0;

  setLevel(level: number): void {
    this.strength = level / 10;
    if (!level) {
      this.lastX = undefined;
      this.time = this.bank = this.pan = this.speed = this.elapsed = 0;
      this.impulse = this.surge = this.series = 0;
    }
  }

  resize(): void {
    this.lastX = undefined;
  }

  hit(): void {
    if (this.strength) this.impulse = 1;
  }

  nextRound(perfect: boolean): void {
    if (this.strength) this.surge = perfect ? 1 : .35;
  }

  update(dt: number, x: number, width: number, streak: number, boost: boolean): void {
    if (!this.strength || !width || dt <= 0) return;
    this.elapsed += dt;
    this.time += dt * this.strength;
    const dx = x - (this.lastX ?? x);
    this.lastX = x;
    const blend = 1 - Math.exp(-dt * 9);
    this.pan += (clamp(2 * x / width - 1) * this.strength - this.pan) * blend;
    this.bank += (clamp(dx / (dt * 510)) * .145 * this.strength - this.bank) * blend;
    this.series += (Math.min(1, streak / 5) - this.series) * (1 - Math.exp(-dt * 4));
    this.impulse *= Math.exp(-dt * 6);
    this.surge *= Math.exp(-dt * 4);
    const thrust = 1 + .65 * this.series + .35 * this.impulse + 5 * this.surge + (boost ? 3 : 0);
    this.speed += (this.strength * thrust - this.speed) * blend;
    this.distance += dt * this.speed;
  }

  /** Only the hull and its plume bank. The aiming bar and collision circle stay fixed. */
  alignHull(ctx: CanvasRenderingContext2D, pos: Vector2): void {
    ctx.translate(pos.x, pos.y + Math.sin(this.time * 3.6) * this.strength * 1.35);
    ctx.rotate(this.bank);
    ctx.translate(-pos.x, -pos.y);
  }

  paintThrust(ctx: CanvasRenderingContext2D, pos: Vector2, radius: number, color: string): void {
    const power = this.strength;
    if (!power) return;
    ctx.save();
    this.alignHull(ctx, pos);
    ctx.translate(pos.x, pos.y);
    ctx.scale(HULL_SCALE, HULL_SCALE);
    const nozzle = radius * .57;
    const length = radius * (.39 + .56 * power + .35 * this.series + .7 * this.impulse
      + .26 * this.speed + .055 * Math.sin(this.time * 17));
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = power * (.45 + .25 * this.impulse);
    glow(ctx, 0, nozzle + length * .24, radius * .68, color);
    const flame = ctx.createLinearGradient(0, nozzle, 0, nozzle + length);
    flame.addColorStop(0, '#f2fcff');
    flame.addColorStop(.24, '#8eeaff');
    flame.addColorStop(.58, color);
    flame.addColorStop(1, 'transparent');
    ctx.fillStyle = flame;
    ctx.globalAlpha = Math.min(1, power * 1.35);
    ctx.beginPath();
    ctx.moveTo(-radius * .2, nozzle);
    ctx.lineTo(0, nozzle + length);
    ctx.lineTo(radius * .2, nozzle);
    ctx.fill();
    ctx.fillStyle = '#b7ebff';
    for (let i = 0; i < 6; i++) {
      const age = (this.time * 2.8 + i / 6) % 1;
      ctx.globalAlpha = power * (1 - age) * .85;
      ctx.fillRect(Math.sin(i * 42 + this.time * 3) * (2 + 5 * age),
        nozzle + age * length * 1.6, 1.15, 2.2);
    }
    ctx.restore();
  }

  // A single, distant highlight between stretches of ordinary flight.
  encounter(ctx: CanvasRenderingContext2D, width: number, height: number, accent: string): void {
    if (this.strength < .4) return;
    const period = 49;
    const index = Math.floor((this.elapsed + period - 18) / period);
    const limb = index % 3 === 2;
    const t = ((this.elapsed + period - 18) % period) / (limb ? 9 : 1.35);
    if (t >= 1) return;
    ctx.save();
    if (index % 2) {
      ctx.translate(width, 0);
      ctx.scale(-1, 1);
    }
    if (limb) {
      // Only a thin crescent grazes the outside tenth of the screen.
      const radius = Math.min(width * .32, height * .24);
      const x = width + radius * .72;
      const y = height * (1.4 * t - .2);
      const rim = ctx.createRadialGradient(x, y, radius * .72, x, y, radius * 1.07);
      rim.addColorStop(0, '#060c24');
      rim.addColorStop(.63, '#182c56');
      rim.addColorStop(.78, accent);
      rim.addColorStop(.8, '#d7faff');
      rim.addColorStop(.82, accent);
      rim.addColorStop(1, 'transparent');
      ctx.globalAlpha = Math.sin(t * Math.PI) * this.strength * .43;
      ctx.fillStyle = rim;
      ctx.fillRect(x - radius * 1.07, y - radius * 1.07, radius * 1.07, radius * 2.14);
      ctx.restore();
      return;
    }
    const x = width * (1.04 - .46 * t), y = height * (.10 + .18 * t);
    const length = Math.min(125, width * .23);
    const dy = length * height * .18 / (width * .46);
    const trail = ctx.createLinearGradient(x, y, x + length, y - dy);
    trail.addColorStop(0, '#edfaff');
    trail.addColorStop(.33, accent);
    trail.addColorStop(1, 'transparent');
    ctx.globalAlpha = Math.sin(t * Math.PI) * this.strength * .72;
    ctx.strokeStyle = trail;
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + length, y - dy);
    ctx.stroke();
    glow(ctx, x, y, 4, '#eaffff');
    ctx.restore();
  }
}
