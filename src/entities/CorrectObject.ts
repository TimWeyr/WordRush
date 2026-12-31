import { focusedWord, type Focus } from '@/core/wordFocus';
// Correct Object - should be collected by ship

import { labelSize, WordLayer, type Rim } from '@/core/WordLayer';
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

  rim?: Rim;
  private isZenMode: boolean = false;

  constructor(
    position: Vector2,
    entry: CorrectEntry,
    colorCoded: boolean,
    speedMultiplier: number,
    baseSpeed: number,
    isLernmodus: boolean = false,
    isZenMode: boolean = false,
    rim?: Rim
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
    this.rim = rim;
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
    layer.draw(renderer.getContext(), this.position, this.labelText(), this.entry.visual.fontSize || 1,
      this.isLernmodus ? 'solution' : 'neutral', this.rim, this.focus);
  }

  private labelText(): string {
    return this.isLernmodus && this.collectionOrder ? `${this.collectionOrder}. ${this.word}` : this.word;
  }

  fitHitBox(screenWidth: number): void {
    this.hitBox = labelSize(this.labelText(), this.entry.visual.fontSize || 1, screenWidth, this.rim);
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

