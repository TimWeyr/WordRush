// Ship entity - player-controlled

import { surfaceRatio } from '@/core/canvasSurface';
import { GameObject } from './GameObject';
import type { Vector2, ShipConfig } from '@/types/game.types';
import type { FlightMotion } from '@/effects/FlightMotion';
import type { Renderer } from '@/core/Renderer';

const DEFAULT_SHIP_SKIN = '/assets/ships/default_ship.svg';

/** The hull art leaves a wide margin in its box. Drawing larger does not touch the collision circle. */
export const HULL_SCALE = 1.4;

export class Ship extends GameObject {
  health: number;
  maxHealth: number;
  targetPosition: Vector2;
  smoothFactor: number;
  maxSpeed: number;
  lastShotTime: number;
  shotCooldown: number;
  damageBlink: number; // For visual feedback
  shipSkinPath?: string;
  sprites: { [key: string]: HTMLImageElement } = {};
  shipSkinLoaded: boolean = false;
  currentState: 'idle' | 'damage' | 'shield' | 'boost' = 'idle';
  
  shakeAmount: number = 0; // Screen shake intensity
  shakeTime: number = 0; // Shake duration
  sparks: Array<{x: number; y: number; vx: number; vy: number; life: number; maxLife: number}> = [];
  
  isShielded: boolean = false;
  isBoosting: boolean = false;
  private skinImages: HTMLImageElement[] = [];
  private skinToken = 0;

  constructor(position: Vector2, config: ShipConfig) {
    super(position, config.radius);
    this.health = config.health;
    this.maxHealth = config.health;
    this.targetPosition = { ...position };
    this.smoothFactor = config.smoothFactor;
    this.maxSpeed = config.maxSpeed;
    this.lastShotTime = 0;
    this.shotCooldown = config.shotCooldown;
    this.damageBlink = 0;
    this.shipSkinPath = config.shipSkin;
    
    // Load ship skins if provided, otherwise load default_ship
    if (this.shipSkinPath) {
      console.log(`🚀 [Ship] Loading ship skin from path: "${this.shipSkinPath}"`);
      this.loadShipSkins();
    } else {
      console.log(`⚠️ [Ship] No shipSkin provided, loading default_ship.svg`);
      this.shipSkinPath = DEFAULT_SHIP_SKIN;
      this.loadShipSkins();
    }
  }

  private loadShipSkins(): void {
    if (!this.shipSkinPath) return;
    const token = ++this.skinToken;
    const basePath = this.shipSkinPath;
    const retained: HTMLImageElement[] = [];
    this.skinImages = retained;

    const loadImage = (state: 'idle' | 'damage' | 'shield' | 'boost', suffix: string) => {
      const path = suffix === '' ? basePath : basePath.replace(/\.svg$/i, `.${suffix}.svg`);
      const img = new Image();
      retained.push(img);
      img.onload = () => {
        if (token !== this.skinToken || this.skinImages !== retained) return;
        this.sprites[state] = img;
        if (state === 'idle') this.shipSkinLoaded = true;
      };
      img.onerror = () => {
        if (token !== this.skinToken || this.skinImages !== retained) return;
        if (state === 'idle' && basePath !== DEFAULT_SHIP_SKIN) {
          this.shipSkinPath = DEFAULT_SHIP_SKIN;
          this.shipSkinLoaded = false;
          this.sprites = {};
          this.loadShipSkins();
          return;
        }
        if (state !== 'idle' && this.sprites.idle) {
          this.sprites[state] = this.sprites.idle;
        }
      };
      img.src = path;
    };

    loadImage('idle', '');
    loadImage('damage', 'damage');
    loadImage('shield', 'shield');
    loadImage('boost', 'boost');
  }

  setTarget(target: Vector2): void {
    this.targetPosition = { ...target };
  }

  setShield(active: boolean): void {
    this.isShielded = active;
    this.updateState();
  }

  setBoost(active: boolean): void {
    this.isBoosting = active;
    this.updateState();
  }

  private updateState(): void {
    if (this.isBoosting) {
      this.currentState = 'boost';
    } else if (this.isShielded) {
      this.currentState = 'shield';
    } else if (this.health < 6 || this.damageBlink > 0) {
      // Show damage state if health is low (< 6 matches spark effect) OR actively taking damage
      this.currentState = 'damage';
    } else {
      this.currentState = 'idle';
    }
  }

  update(deltaTime: number): void {
    // Smooth follow toward target
    const dx = this.targetPosition.x - this.position.x;
    const dy = this.targetPosition.y - this.position.y;
    
    // smoothFactor is the share covered in one 60 Hz frame. Every refresh rate follows the same curve.
    const follow = 1 - (1 - this.smoothFactor) ** (deltaTime * 60);
    this.position.x += dx * follow;
    this.position.y += dy * follow;

    // Update damage blink
    if (this.damageBlink > 0) {
      this.damageBlink -= deltaTime;
      this.updateState(); // Re-evaluate state after blink ends
    }
    
    // Update shake
    if (this.shakeTime > 0) {
      this.shakeTime -= deltaTime;
      if (this.shakeTime <= 0) {
        this.shakeAmount = 0;
      }
    }
    
    this.updateState(); // Check health-based state

    // Continuous sparks when health < 6
    if (this.health < 6 && this.health > 0) {
      // Spawn rate increases with lower health
      const spawnRate = (6 - this.health) * 3; // More sparks at lower HP
      const spawnChance = spawnRate * deltaTime;
      
      if (Math.random() < spawnChance) {
        const angle = Math.random() * Math.PI * 2;
        const speed = 50 + Math.random() * 50;
        this.sparks.push({
          x: this.position.x + (Math.random() - 0.5) * this.radius,
          y: this.position.y + (Math.random() - 0.5) * this.radius,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 30,
          life: 0.3 + Math.random() * 0.4,
          maxLife: 0.3 + Math.random() * 0.4
        });
      }
    }
    
    // Update sparks
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const spark = this.sparks[i];
      spark.x += spark.vx * deltaTime;
      spark.y += spark.vy * deltaTime;
      spark.vy += 200 * deltaTime; // Gravity
      spark.life -= deltaTime;
      
      if (spark.life <= 0) {
        this.sparks.splice(i, 1);
      }
    }
  }

  render(renderer: Renderer, motion?: FlightMotion): void {
    // Blink effect when damaged
    const isBlinking = this.damageBlink > 0 && Math.floor(this.damageBlink * 10) % 2 === 0;
    
    if (isBlinking) return; // Don't render when blinking
    
    // Apply shake offset
    let shakeOffsetX = 0;
    let shakeOffsetY = 0;
    if (this.shakeTime > 0) {
      shakeOffsetX = (Math.random() - 0.5) * this.shakeAmount;
      shakeOffsetY = (Math.random() - 0.5) * this.shakeAmount;
    }
    
    const renderPos = {
      x: this.position.x + shakeOffsetX,
      y: this.position.y + shakeOffsetY
    };
    
    // Get current sprite based on state, fallback to idle, then fallback to undefined
    const currentSprite = this.sprites[this.currentState] || this.sprites['idle'];

    const hull = motion?.strength ? renderer.getContext() : undefined;
    if (hull && motion) {
      hull.save();
      motion.alignHull(hull, renderPos);
    }

    // Render ship skin if loaded
    if (this.shipSkinLoaded && currentSprite) {
      const size = this.radius * 2 * HULL_SCALE;
      renderer.renderImage(
        currentSprite,
        renderPos,
        { width: size, height: size }
      );
    } else {
      const color = this.currentState === 'damage' ? '#ff4444' :
                    this.currentState === 'shield' ? '#44ff44' :
                    '#4a90e2';
      renderer.renderDiamond(renderPos, this.radius * 0.9, color);
      renderer.renderCircle(renderPos, this.radius * 0.22, '#ffffff');
    }
    
    hull?.restore();

    if (this.isShielded) {
      const ctx = renderer.getContext();
      ctx.save();
      ctx.translate(renderPos.x, renderPos.y);
      ctx.strokeStyle = '#92ecff';
      ctx.shadowColor = '#49cbff';
      ctx.shadowBlur = 9 * surfaceRatio(ctx.canvas);
      ctx.lineWidth = 1.8;
      for (let i = 0; i < 6; i++) {
        const angle = i * Math.PI / 3;
        ctx.beginPath();
        ctx.arc(0, 0, this.radius * HULL_SCALE, angle + 0.06, angle + Math.PI / 3 - 0.06);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Render sparks
    for (const spark of this.sparks) {
      const alpha = spark.life / spark.maxLife;
      const sparkColor = `rgba(255, ${200 + Math.floor(55 * alpha)}, 100, ${alpha})`;
      renderer.renderCircle(
        { x: spark.x, y: spark.y },
        2,
        sparkColor,
        undefined
      );
    }
  }

  canShoot(): boolean {
    const now = performance.now() / 1000;
    return (now - this.lastShotTime) >= this.shotCooldown;
  }

  shoot(): void {
    this.lastShotTime = performance.now() / 1000;
  }

  takeDamage(amount: number): void {
    this.health = Math.max(0, this.health - amount);
    this.damageBlink = 0.5; // Blink for 0.5 seconds
  }
  
  triggerDamageEffects(currentHealth: number): void {
    // Shake effect (more intense at lower health)
    this.shakeAmount = 10 + (6 - currentHealth) * 2; // More shake at lower HP
    this.shakeTime = 0.3; // Shake for 300ms
    
    // Burst of sparks on collision (more sparks at lower health)
    const sparkCount = Math.floor(8 + (6 - currentHealth) * 3);
    for (let i = 0; i < sparkCount; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 100 + Math.random() * 150;
      this.sparks.push({
        x: this.position.x,
        y: this.position.y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 50, // Slight upward bias
        life: 0.5 + Math.random() * 0.5,
        maxLife: 0.5 + Math.random() * 0.5
      });
    }
  }

  isAlive(): boolean {
    return this.health > 0;
  }
}

