import { focusedWord, type Focus } from '@/core/wordFocus';
// Correct Object - should be collected by ship

import { WordLayer } from '@/core/WordLayer';
import { GameObject } from './GameObject';
import type { Vector2 } from '@/types/game.types';
import type { CorrectEntry } from '@/types/content.types';
import type { Renderer } from '@/core/Renderer';
import { feedbackColor } from '@/core/feedbackPaint';

export class CorrectObject extends GameObject {
  entry: CorrectEntry;
  word: string;
  private readonly focus: Focus | null;
  points: number;
  speed: number;
  speedMultiplier: number;
  collectionOrder?: number;
  context: string;
  colorCoded: boolean;
  isLernmodus: boolean;
  
  // Visual animation properties
  pulsatePhase: number = 0;
  shakeOffset: number = 0;
  glowIntensity: number = 0;
  hasLoggedVariant: boolean = false; // Debug flag to log variant once

  private isZenMode: boolean = false;

  constructor(
    position: Vector2,
    entry: CorrectEntry,
    colorCoded: boolean,
    speedMultiplier: number,
    baseSpeed: number,
    isLernmodus: boolean = false,
    isZenMode: boolean = false
  ) {
    const radius = entry.visual.collisionRadius || 40;
    super(position, radius);
    
    this.entry = entry;
    const raw = entry.entry.word || '';
    this.focus = focusedWord(raw, entry.visual.appearance);
    this.word = this.focus?.text ?? raw;
    this.points = entry.points;
    this.speed = entry.speed * speedMultiplier * baseSpeed;
    this.speedMultiplier = speedMultiplier;
    this.collectionOrder = entry.collectionOrder;
    this.context = entry.context;
    this.colorCoded = colorCoded;
    this.isLernmodus = isLernmodus;
    this.isZenMode = isZenMode;
    
    // Set initial velocity
    if (isZenMode) {
      // ZEN MODE: Static objects (no movement)
      this.velocity.y = 0;
      this.velocity.x = 0;
    } else {
      // NORMAL MODE: Moving downward/toward base
      this.velocity.y = this.speed;
    }
  }

  update(deltaTime: number): void {
    // ZEN MODE: No position changes, but still update animations
    if (!this.isZenMode) {
      // Apply behavior-based movement
      const behavior = this.entry.behavior || 'linear_inward';
      
      switch (behavior) {
        case 'seek_center': {
          // Move toward screen center
          const targetX = 400; // Screen width / 2 (from config)
          const dx = targetX - this.position.x;
          const attractForce = 0.3;
          this.velocity.x = dx * attractForce;
          break;
        }
        
        case 'zigzag': {
          // Sine wave horizontal movement
          const amplitude = 80;
          const frequency = 2;
          this.velocity.x = Math.cos(this.spawnTime * frequency) * amplitude;
          break;
        }
        
        case 'linear_inward':
        default:
          // Standard straight down (velocity already set in constructor)
          break;
      }
      
      // Move downward (only in normal mode)
      this.position.x += this.velocity.x * deltaTime;
      this.position.y += this.velocity.y * deltaTime;
    } else {
      // ZEN MODE: Keep velocity at 0
      this.velocity.x = 0;
      this.velocity.y = 0;
    }
    
    // Update animation phases
    if (this.entry.visual.pulsate) {
      this.pulsatePhase += deltaTime * 3; // 3 cycles per second
    }
    
    if (this.entry.visual.shake) {
      this.shakeOffset = Math.sin(this.spawnTime * 10) * 5;
    }
    
    if (this.entry.visual.glow) {
      this.glowIntensity = 0.5 + Math.sin(this.spawnTime * 4) * 0.5;
    }
  }

  render(renderer: Renderer, layer = new WordLayer()): void {
    const text = this.isLernmodus && this.collectionOrder
      ? `${this.collectionOrder}. ${this.word}`
      : this.word;
    layer.draw(renderer.getContext(), this.position, text, this.entry.visual.fontSize || 1,
      this.isLernmodus ? 'solution' : 'neutral', 0, this.focus);
  }

  getDisplayColor(): string {
    return feedbackColor({
      result: 'correct',
      surface: 'body',
      mode: this.colorCoded ? 'lernmodus' : 'shooter',
      contentColor: this.entry.visual.color,
    });
  }
}

