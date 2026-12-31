import { surfaceSize } from '@/core/canvasSurface';
import type { Vector2 } from '@/types/game.types';
import type { Renderer } from '@/core/Renderer';
import { feedbackColor, type FeedbackPaint } from '@/core/feedbackPaint';

export interface ParticleConfig {
  position: Vector2;
  velocity: Vector2;
  color: string;
  size: number;
  lifetime: number;
  fadeOut?: boolean;
  gravity?: boolean;
  friction?: number; // 0-1 (1 = no friction, 0.9 = slows down)
  text?: string; // If set, renders text instead of circle
  shape?: 'dot' | 'ring';
  growth?: number; // Radius added per second. Used by the shockwave ring.
}

export class Particle {
  position: Vector2;
  velocity: Vector2;
  color: string;
  size: number;
  lifetime: number;
  maxLifetime: number;
  fadeOut: boolean;
  gravity: boolean;
  friction: number;
  text?: string;
  shape: 'dot' | 'ring';
  growth: number;
  isActive: boolean = true;

  constructor(config: ParticleConfig) {
    this.position = { ...config.position };
    this.velocity = { ...config.velocity };
    this.color = config.color;
    this.size = config.size;
    this.lifetime = config.lifetime;
    this.maxLifetime = config.lifetime;
    this.fadeOut = config.fadeOut ?? true;
    this.gravity = config.gravity ?? false;
    this.friction = config.friction ?? 1;
    this.text = config.text;
    this.shape = config.shape ?? 'dot';
    this.growth = config.growth ?? 0;
  }

  update(deltaTime: number): void {
    // Update position
    this.position.x += this.velocity.x * deltaTime;
    this.position.y += this.velocity.y * deltaTime;
    if (this.growth !== 0) {
      this.size += this.growth * deltaTime;
    }

    // Apply gravity if enabled
    if (this.gravity) {
      this.velocity.y += 1000 * deltaTime; // Increased from 300 for visible drop
    }
    
    // Apply friction
    if (this.friction < 1) {
      this.velocity.x *= Math.pow(this.friction, deltaTime * 60); // Frame-rate independent friction
      this.velocity.y *= Math.pow(this.friction, deltaTime * 60);
    }

    // Update lifetime
    this.lifetime -= deltaTime;
    if (this.lifetime <= 0) {
      this.isActive = false;
    }
  }

  render(renderer: Renderer): void {
    const alpha = this.fadeOut 
      ? this.lifetime / this.maxLifetime 
      : 1;

    const colorWithAlpha = this.color.includes('rgba')
      ? this.color
      : this.color.startsWith('#') 
        ? this.hexToRgba(this.color, alpha)
        : this.color.replace('rgb', 'rgba').replace(')', `, ${alpha})`);

    if (this.text) {
      const ctx = renderer.getContext();
      ctx.save();
      const fontSize = Math.min(20, this.size);
      ctx.font = '700 ' + fontSize + 'px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const max = Math.max(1, surfaceSize(ctx.canvas).width - 22);
      const half = Math.min(max, ctx.measureText(this.text).width) / 2 + 5;
      const x = Math.max(half, Math.min(surfaceSize(ctx.canvas).width - half, this.position.x));
      ctx.globalAlpha = Math.min(1, alpha * 2);
      ctx.strokeStyle = '#070e21';
      ctx.lineWidth = 3;
      ctx.strokeText(this.text, x, this.position.y - 23, max);
      ctx.fillStyle = this.color;
      ctx.fillText(this.text, x, this.position.y - 23, max);
      ctx.restore();
    } else if (this.shape === 'ring') {
      renderer.renderRing(
        this.position,
        this.size,
        this.color,
        Math.max(1.5, 3.5 * alpha),
        alpha
      );
    } else {
      // Render particle circle
      renderer.renderCircle(
        this.position,
        this.size,
        colorWithAlpha,
        undefined,
        alpha
      );
    }
  }
  
  private hexToRgba(hex: string, alpha: number): string {
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }
}

// Floating Text factory
export function createFloatingText(
  position: Vector2,
  text: string,
  color: string,
  size: number = 24
): Particle {
  return new Particle({
    position: { ...position },
    velocity: { x: 0, y: -69 },
    color,
    size,
    lifetime: 0.92,
    fadeOut: true,
    gravity: false,
    friction: 0.98, // Slows down slightly
    text
  });
}

// Explosion factory functions
export function createExplosion(
  position: Vector2,
  color: string | FeedbackPaint,
  particleCount: number = 15,
  type: 'correct' | 'distractor' | 'collection' = 'correct',
  points: number = 100,
  damage: number = 1
): Particle[] {
  const particles: Particle[] = [];
  const resolved = typeof color === 'string' ? color : feedbackColor(color);
  const ringGrowth = type === 'collection' ? 220 : type === 'distractor' ? 160 : 90;
  particles.push(new Particle({
    position: { ...position },
    velocity: { x: 0, y: 0 },
    color: resolved,
    size: 8,
    lifetime: 0.38,
    fadeOut: true,
    gravity: false,
    friction: 1,
    shape: 'ring',
    growth: ringGrowth,
  }));
  
  // Scale by points (50-300 range)
  const pointsScale = Math.min(Math.max((points - 50) / 250, 0), 1); // 0-1
  const damageMultiplier = type === 'distractor' ? damage : 1;
  
  // Helper function to check if color is in red-orange range
  const isRedOrangeColor = (hexColor: string): boolean => {
    if (!hexColor.startsWith('#')) return false;
    const num = parseInt(hexColor.slice(1), 16);
    const r = (num >> 16) & 0xff;
    const g = (num >> 8) & 0xff;
    const b = num & 0xff;
    return r > 200 && g > 50 && g < 200 && b < 100;
  };
  
  // Removed unused isRedOrangeExplosion variable
  
  // Particle Count Calculation
  let finalParticleCount = particleCount;
  
  if (type === 'distractor') {
     finalParticleCount = Math.floor(particleCount * (1 + pointsScale * 2.5) * damageMultiplier * 1.5);
  } else if (type === 'collection') {
     finalParticleCount = Math.floor(particleCount * (0.55 + pointsScale * 0.35)); 
  } else {
     // Normal correct shot (sad/small)
     finalParticleCount = Math.floor(particleCount * (1 + pointsScale * 1.5) * damageMultiplier);
  }

  const baseSpeed = type === 'distractor' 
    ? 180 + pointsScale * 250
    : type === 'collection'
    ? 94 + pointsScale * 75
    : 60 + pointsScale * 90;
  
  const baseSize = type === 'distractor'
    ? 6 + pointsScale * 10 * damageMultiplier
    : type === 'collection'
    ? 1.4 + pointsScale
    : 2 + pointsScale * 4;
  
  const baseLifetime = type === 'distractor'
    ? 0.8 + pointsScale * 1.0
    : type === 'collection'
    ? 0.33 + pointsScale * 0.11
    : 0.3 + pointsScale * 0.5;

  // Color variations
  const colors = [resolved];
  
  if (isRedOrangeColor(resolved) && type !== 'collection') {
    // Red-orange fiery colors palette
    colors.push('#ff2200', '#ff4400', '#ff6600', '#ff3300', '#ff8800', '#ff5500');
  } else if (type === 'collection' && typeof color !== 'string' && color.mode === 'shooter') {
    colors.push(resolved, resolved, '#ffffff');
  } else if (type === 'collection') {
    colors.push('#ffffff', '#9cfff1', '#52f0da', '#9dd7ff'); 
  } else {
    colors.push('#ffffff', '#ffff88', '#aaffff');
  }
  
  for (let i = 0; i < finalParticleCount; i++) {
    const baseAngle = (Math.PI * 2 * i) / finalParticleCount;
    const randomSpread = (Math.random() - 0.5) * 0.5;
    const angle = baseAngle + randomSpread;
    
    // Speed variation
    const speedVariation = 0.5 + Math.random() * 1.0;
    const speed = baseSpeed * speedVariation;
    
    const size = baseSize * (0.5 + Math.random() * 0.8);
    const lifetime = baseLifetime * (0.7 + Math.random() * 0.6);
    
    // Pick random color
    const particleColor = colors[Math.floor(Math.random() * colors.length)];
    
    const useGravity = type === 'distractor';

    particles.push(new Particle({
      position: { ...position },
      velocity: {
        x: Math.cos(angle) * speed,
        y: Math.sin(angle) * speed
      },
      color: particleColor,
      size: size,
      lifetime: lifetime,
      fadeOut: true,
      gravity: useGravity,
      friction: 0.96 // Add bit more air resistance for confetti feel
    }));
  }

  particles.push(new Particle({
    position: { ...position },
    velocity: { x: 0, y: 0 },
    color: '#ffffff',
    size: type === 'collection' ? 14 : 8,
    lifetime: 0.16,
    fadeOut: true,
    gravity: false,
    friction: 1,
  }));
  
  return particles;
}

