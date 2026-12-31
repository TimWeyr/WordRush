import { AccentBurst, beamColor, type Scene } from '@/effects/FlightStyle';
import { progressWrites } from './orbitProgress';
// Shooter Engine - orchestrates gameplay

import type { AnswerHistory } from '@/infra/providers/AnswerHistory';
import type { AnswerEventType } from '@/logic/answerSelection';
import { Capture } from '@/effects/Capture';
import { Ship } from '@/entities/Ship';
import { BaseEntity } from '@/entities/BaseEntity';
import { CorrectObject } from '@/entities/CorrectObject';
import { DistractorObject } from '@/entities/DistractorObject';
import { Laser } from '@/entities/Laser';
import { Particle, createExplosion, createFloatingText } from '@/entities/Particle';
import { CollisionSystem } from '@/core/CollisionSystem';
import { sessionManager } from '@/infra/utils/SessionManager';
import { supabase } from '@/infra/supabase/client';
import { calculateMaxPossibleScore } from '@/utils/ScoreCalculator';
import type { CorrectEntry, DistractorEntry, Item } from '@/types/content.types';
import type { GameMode, Vector2, ContextEventData } from '@/types/game.types';
import type { ItemLearningState } from '@/types/progress.types';
import type { GameObject } from '@/types/game.types';
import type { ShipConfig } from '@/types/game.types';
import {
  collectionOrderBonusApplies,
  orderBonusPoints,
  decisionClass,
  isPerfectRound,
  scoreCorrectCollection,
  scoreCorrectReachedBase,
  scoreCorrectShot,
  scoreDistractorShot,
  streakAfterCorrect,
  streakAfterMistake,
  type DecisionClass,
  type RoundResult,
} from '@/logic/learningRules';
import { RoundHint } from '@/effects/RoundHint';
import { hasSequence } from '@/logic/answerSelection';
import { placeStill, planFlight } from '@/logic/flightPlan';
import { planSpawns, type PlannedSpawn } from '@/logic/spawnPlan';
import { focusedWord } from '@/core/wordFocus';
import { labelSize, type Rim } from '@/core/WordLayer';
import { createPraise, createRimShards } from '@/effects/Praise';
import { applyLaserCredit, applyLaserError, firstLaserTarget, initialLaserUpgrade, LASER_THRESHOLD } from './instantLaser';

export interface FlightAction {
  film?: string;
  round: number;
  base: string;
  word: string;
  redirect?: string;
  context?: string;
  event: AnswerEventType | 'order';
  points: number;
  speedBonus?: number;
  level?: number;
  /** Visible time in this flight only. Never inferred as reading or sent to game_events. */
  feedbackDurationMs?: number;
  /** A wrong word chosen in the quiz. */
  tapped?: boolean;
}

// Game Event Type for batch logging
interface GameEvent {
  // Session & User Info
  sessionId: string;
  userId?: string;
  
  // Timestamps
  timestamp: string;
  spawnTimestamp: number;
  timeSinceSpawn: number;
  
  // Event Info
  eventType: AnswerEventType;
  gameMode: GameMode;
  
  // Item Info
  itemId: string;
  roundUuid?: string;
  itemUuid?: string;
  itemLevel?: number;
  word?: string;
  objectType: 'correct' | 'distractor';
  
  // Content Info
  chapterId?: string;
  themeId?: string;
  universeId?: string;
  
  // Position & Movement
  positionX: number;
  positionY: number;
  velocityX: number;
  velocityY: number;
  speed: number;
  objectBaseSpeed: number;
  
  // Gameplay Settings
  objectSpeedMultiplier?: number;
  objectsPerSecond?: number;
  maxCorrect?: number;
  maxDistractors?: number;
  isZenMode?: boolean;
  gameBaseSpeed: number;
  laserSpeed: number;
  shipHealth: number;
  shipMaxHealth: number;
  
  // Game State
  scoreChange: number;
  sessionScore: number;
  roundScore: number;
  streak: number;
  reactionTime: number;
  
  // Context
  context?: string;
  points?: number;
}

export interface ShooterConfig {
  screenWidth: number;
  screenHeight: number;
  baseSpeed: number;
  shipConfig: ShipConfig;
  laserSpeed: number;
  laserColor: string;
  /** The player's own colour, also over a scene's. */
  laserChoice?: string;
  spawnRateMultiplier?: number;
  // New gameplay settings
  objectSpeedMultiplier?: number;  // Separate from animation speed
  objectsPerSecond?: number;        // Spawn rate (0 = instant)
  maxCorrect?: number;              // Max correct objects (1-10)
  maxDistractors?: number;          // Max distractor objects (1-10)
  isZenMode?: boolean;              // Zen mode: static objects
  userId?: string;                 // User UUID from Supabase (optional)
  history?: Pick<AnswerHistory, 'forRound' | 'record'>;
  training?: boolean;
  /** Show right and wrong words briefly before every shooter round. */
  blinkHint?: boolean;
  // Content info for logging
  chapterId?: string;              // Current chapter ID
  themeId?: string;                 // Current theme ID
  universeId?: string;               // Current universe ID
}

export interface SpawnEntry {
  type: 'correct' | 'distractor';
  entry: any;
  spawnTime: number;
  spawned: boolean;
  /** Start lane in pixels. Zen words look for their own spot. */
  x?: number;
}

export interface RoundDecisionView {
  object: CorrectObject | DistractorObject;
  word: string;
  role: 'correct' | 'distractor';
  itemUuid?: string;
  result?: RoundResult;
  kind?: DecisionClass;
}

interface PlayedDecision {
  object: CorrectObject | DistractorObject;
  word: string;
  role: 'correct' | 'distractor';
  itemUuid?: string;
  collectionOrder?: number;
  result?: RoundResult;
}

// Far enough above the base plate to leave the exhaust visible.
const SHIP_START = 150;

export class ShooterEngine {
  // Entities
  private ship: Ship;
  private base: BaseEntity;
  private objects: (CorrectObject | DistractorObject)[] = [];
  private lasers: Laser[] = [];
  private particles: Particle[] = [];
  
  // Systems
  private collisionSystem: CollisionSystem;
  
  // State
  private currentItem: Item | null = null;
  private spawnQueue: SpawnEntry[] = [];
  private elapsedTime: number = 0;
  private trails: DistractorObject[] = [];

  getRedirectTrails(): readonly DistractorObject[] {
    return this.trails;
  }
  private roundScore: number = 0;
  readonly flightActions: FlightAction[] = [];
  private sessionScore: number = 0;
  private gameMode: GameMode;
  private collectionOrderTracker: number[] = [];
  private roundDecisions: PlayedDecision[] = [];
  private roundCompleted: boolean = false;
  private gameOverTriggered: boolean = false;
  
  // New gameplay state
  private streak: number = 0;
  private laserUpgrade = initialLaserUpgrade;
  private levelEndFlying: boolean = false;
  private isLastRoundOfChapter: boolean = false;
  private roundIndex = 0;
  private hint?: RoundHint;
  private hinted = false;
  private readonly comebacks = new WeakSet<CorrectObject | DistractorObject>();

  // Config
  private config: ShooterConfig;
  private scene?: Scene;
  private userId?: string; // User UUID from Supabase
  
  // Context message settings
  private showFeedback: boolean = true;
  private showCorrectShot: boolean = true;           // ❌ Richtige abgeschossen (Fehler)
  private showDistractorCollision: boolean = true;   // 💥 Falsche eingesammelt (Fehler)
  private showCorrectCollect: boolean = false;       // ✅ Richtige eingesammelt (Erfolg)
  private showDistractorShot: boolean = false;       // 💚 Falsche abgeschossen (Erfolg)
  private pauseOnContextMessages: boolean = false;
  
  // Event logging buffer for batch uploads
  private eventBuffer: GameEvent[] = [];
  private flushInProgress: boolean = false;
  
  // Callbacks
  onAction?: (action: FlightAction) => void;
  roundGoal = 0;
  private onScoreChange?: (score: number) => void;
  private onContextShow?: (data: ContextEventData) => void;
  private onHealthChange?: (health: number) => void;
  private onRoundComplete?: (score: number, perfect: boolean) => void;
  private onGameOver?: () => void;
  private onPauseRequest?: () => void;

  constructor(config: ShooterConfig, gameMode: GameMode) {
    this.config = config;
    this.gameMode = gameMode;
    this.userId = config.userId; // Store user ID for logging
    
    // Calculate safe area offset for mobile devices (accounting for browser UI)
    const safeAreaBottom = 20; // Extra padding for mobile browser UI
    const baseYPosition = config.screenHeight - 50 - safeAreaBottom;
    const shipYPosition = config.screenHeight - SHIP_START - safeAreaBottom;
    
    // Create ship
    this.ship = new Ship(
      { x: config.screenWidth / 2, y: shipYPosition },
      config.shipConfig
    );
    
    // Create base at bottom center with safe area offset
    this.base = new BaseEntity({ x: config.screenWidth / 2, y: baseYPosition });
    
    // Collision system
    this.collisionSystem = new CollisionSystem(0.9);
  }

  resize(width: number, height: number): void {
    const dx = width / 2 - this.config.screenWidth / 2;
    const dy = height - this.config.screenHeight;
    if (dx === 0 && dy === 0) return;
    this.config.screenWidth = width;
    this.config.screenHeight = height;
    this.ship.position.x += dx;
    this.ship.position.y += dy;
    this.ship.targetPosition.x += dx;
    this.ship.targetPosition.y += dy;
    this.base.position.x += dx;
    this.base.position.y += dy;
    for (const obj of this.objects) {
      obj.position.x *= width / (width - 2 * dx);
      obj.fitHitBox(width);
    }
    for (const entry of this.spawnQueue) {
      if (entry.x !== undefined) entry.x *= width / (width - 2 * dx);
    }
  }

  // Load a new round
  loadRound(item: Item, learningState: ItemLearningState, isLastRound: boolean = false, roundIndex = 0, scene?: Scene): void {
    this.scene = scene;
    console.log('🎮 LOADING ROUND:', item.id, '| Last Round:', isLastRound);
    console.log('📊 Item Data:', item);
    console.log('🧠 Learning State:', learningState);
    
    this.currentItem = item;
    this.isLastRoundOfChapter = isLastRound;
    this.roundIndex = roundIndex;
    this.elapsedTime = 0;
    this.roundScore = 0;
    this.collectionOrderTracker = [];
    this.roundDecisions = [];
    // Previous corrections can finish fading, outside the new collision set.
    this.trails = this.objects.filter((obj): obj is DistractorObject =>
      obj instanceof DistractorObject && obj.isRedirected && obj.active);
    this.objects = [];
    this.lasers = [];
    this.roundCompleted = false; // Reset flag for new round
    this.gameOverTriggered = false; // Reset game over flag for new round
    this.levelEndFlying = false;
    this.ship.setBoost(false); // Reset boost for new round
    // Note: Streak and Shield are PERSISTENT across rounds in the same session!
    // Do NOT reset this.streak or this.ship.setShield(false) here.
    
    // Reset ship position ONLY if it flew away (out of bounds)
    const safeAreaBottom = 20;
    const defaultY = this.config.screenHeight - SHIP_START - safeAreaBottom;
    const defaultX = this.config.screenWidth / 2;
    
    // Check if ship is off-screen (both X and Y axes)
    // This handles: level-end fly-out, screen resize, or any edge cases
    const isOffScreen = 
      this.ship.position.x < -50 || 
      this.ship.position.x > this.config.screenWidth + 50 ||
      this.ship.position.y < -50 || 
      this.ship.position.y > this.config.screenHeight + 50;
    
    if (isOffScreen) {
      // Ship is off-screen - reset to safe default position
      this.ship.position.x = defaultX;
      this.ship.position.y = defaultY;
      console.log('🔄 Ship was off-screen, reset to default position:', { x: defaultX, y: defaultY });
    }
    
    // Set target to CURRENT position (no automatic movement between rounds!)
    this.ship.setTarget({ x: this.ship.position.x, y: this.ship.position.y });
    
    // Set base
    this.base.setContent(item.base);
    
    // Build spawn queue
    this.buildSpawnQueue(item, learningState);
    
    console.log('📋 Spawn Queue:', this.spawnQueue.length, 'objects');
  }

  private buildSpawnQueue(item: Item, learningState: ItemLearningState): void {
    this.spawnQueue = [];
    
    // Color-coded ONLY in Lernmodus
    const colorCoded = this.gameMode === 'lernmodus';
    
    // Use new objectSpeedMultiplier (separate from animation)
    const objectSpeedMultiplier = this.config.objectSpeedMultiplier ?? learningState.difficultyScaling.currentSpeedMultiplier;
    const objectsPerSecond = this.config.objectsPerSecond ?? 2.5; // Default: 2.5 obj/sec
    const isZenMode = this.config.isZenMode ?? false;
    
    const maxCorrect = this.config.maxCorrect ?? 10;
    const maxDistractors = this.config.maxDistractors ?? 10;
    const zenMovement = isZenMode || objectsPerSecond === 0;
    const blinkHint = !!this.config.blinkHint && this.gameMode === 'shooter';
    const planned = planSpawns({
      correct: item.correct,
      history: this.config.history?.forRound(item.roundUuid),
      training: this.config.training,
      distractors: item.distractors,
      maxCorrect,
      maxDistractors,
      objectsPerSecond,
      isZenMode,
      universeId: this.config.universeId,
      mode: this.gameMode,
      roundIndex: this.roundIndex,
      shuffleLanes: blinkHint,
    });
    this.hint = blinkHint ? new RoundHint(planned, item.base) : undefined;
    this.hinted = !!this.hint?.active;

    console.log('🎨 Color Coding:', colorCoded, '| Mode:', this.gameMode);
    console.log('⚡ Object Speed Multiplier:', objectSpeedMultiplier);
    console.log('📊 Objects:', planned.length, '| Zen movement:', zenMovement);

    this.roundGoal = calculateMaxPossibleScore({
      correct: planned.filter(p => p.type === 'correct').map(p => p.entry as CorrectEntry),
      distractors: planned.filter(p => p.type === 'distractor').map(p => p.entry as DistractorEntry),
    }, this.gameMode);
    const flight = zenMovement ? [] : this.planLanes(planned, objectSpeedMultiplier, hasSequence(item.correct));
    for (const [index, spawn] of planned.entries()) {
      const slot = flight[index];
      this.spawnQueue.push({
        type: spawn.type,
        entry: {
          ...spawn.entry,
          speed: slot?.speed ?? spawn.entry.speed,
          rim: spawn.tough ? 'double' : undefined,
          comeback: spawn.comeback,
          colorCoded,
          speedMultiplier: objectSpeedMultiplier,
          isZenMode: zenMovement,
        },
        spawnTime: slot?.spawnTime ?? spawn.spawnTime,
        x: slot?.x,
        spawned: false,
      });
    }
  }

  /** Words enter from behind the HUD after the first round. */
  private spawnTop(): number {
    return this.roundIndex > 0 ? 54 : -50;
  }

  private planLanes(planned: readonly PlannedSpawn[], speedMultiplier: number, ordered: boolean): ReturnType<typeof planFlight> {
    return planFlight(planned.map(({ type, entry, spawnTime, tough }) => {
      const raw = entry.entry.word ?? '';
      const text = focusedWord(raw, entry.visual.appearance)?.text ?? raw;
      const order = type === 'correct' && this.gameMode === 'lernmodus' && (entry as CorrectEntry).collectionOrder;
      const { width, height } = labelSize(order ? `${order}. ${text}` : text, entry.visual.fontSize || 1,
        this.config.screenWidth, tough ? 'double' : undefined);
      return { text, level: entry.level, width, height, spawnTime };
    }), {
      width: this.config.screenWidth,
      distance: this.config.screenHeight + 40 - this.spawnTop(),
      pixelsPerSecond: this.config.baseSpeed * speedMultiplier,
      ordered,
    });
  }

  update(deltaTime: number, mousePos: Vector2 | null, wordSpeed = 1): void {
    if (!this.currentItem) return;
    
    if (this.hint?.active) {
      this.updateHint(deltaTime, mousePos);
      return;
    }

    // Update elapsed time
    const wordDelta = deltaTime * wordSpeed;
    this.elapsedTime += wordDelta;
    for (const trail of this.trails) trail.update(deltaTime);
    if (this.trails.length) this.trails = this.trails.filter(trail => trail.active);
    
    // Level End Animation (Fly out)
    if (this.levelEndFlying) {
      this.ship.position.y -= 800 * deltaTime; // Fly up fast
      
      // Add engine trail
      if (Math.random() < 0.8) {
         this.particles.push(new Particle({
           position: { x: this.ship.position.x + (Math.random()-0.5)*10, y: this.ship.position.y + 20 },
           velocity: { x: (Math.random()-0.5)*50, y: 100 + Math.random()*100 },
           color: '#44aaff',
           size: 3 + Math.random() * 4,
           lifetime: 0.5,
           fadeOut: true
         }));
      }

      // The shot that ends the level fades out on the departing ship.
      this.updateLasers(deltaTime);
      this.lasers = this.lasers.filter(laser => laser.active);

      // Check if out of screen
      if (this.ship.position.y < -100) {
        this.finishRoundTransition();
      }
      
      this.updateParticles(deltaTime);
      return; // Skip normal update
    }
    
    // Spawn objects
    this.updateSpawning();
    
    this.steerShip(deltaTime, mousePos);
    
    // Update base
    this.base.update(deltaTime);
    
    // Update objects
    for (const obj of this.objects) {
      obj.age += deltaTime;
      obj.update(obj instanceof DistractorObject && obj.isRedirected ? deltaTime : wordDelta);
      
      // Remove if off-screen (below base)
      if (obj.position.y > this.config.screenHeight + obj.radius) {
        this.handleObjectReachedBase(obj);
        obj.destroy();
      }
    }
    
    // Update lasers
    this.updateLasers(deltaTime);
    
    // Update particles
    this.updateParticles(deltaTime);
    
    // Check collisions
    this.handleCollisions();
    
    // Clean up destroyed objects
    this.objects = this.objects.filter(obj => obj.active);
    this.lasers = this.lasers.filter(laser => laser.active);
    // Particles cleanup is handled in updateParticles()
    
    // Check game over FIRST (only once!)
    if (!this.gameOverTriggered && !this.ship.isAlive()) {
      this.gameOver();
      return; // Don't check round complete if game is over
    }
    
    // Check round complete (only once, and only if game is not over!)
    if (!this.roundCompleted && !this.gameOverTriggered && this.isRoundComplete()) {
      console.log('🔔 Round complete detected');
      
      if (this.isLastRoundOfChapter) {
        console.log('🚀 Last round: Starting fly-out sequence');
        this.startRoundEndSequence();
      } else {
        console.log('⏭️ Normal round: Finishing immediately');
        this.roundCompleted = true;
        // Small delay before next round for better feel? Or instant? 
        // Game.tsx handles the delay (10ms currently), let's just call finish directly
        this.finishRoundTransition();
      }
    }
  }
  
  private steerShip(deltaTime: number, mousePos: Vector2 | null): void {
    if (mousePos) {
      // Clamp to screen bounds
      const x = Math.max(this.ship.radius, Math.min(this.config.screenWidth - this.ship.radius, mousePos.x));
      const y = Math.max(this.ship.radius, Math.min(this.config.screenHeight - this.ship.radius, mousePos.y));
      this.ship.setTarget({ x, y });
    }
    this.ship.update(deltaTime);
  }

  /** The round clock stands still, so no word flies before the hint is gone. */
  private updateHint(deltaTime: number, mousePos: Vector2 | null): void {
    this.steerShip(deltaTime, mousePos);
    this.hint?.touch(this.ship.position, this.ship.radius);
    this.hint?.update(deltaTime);
    this.base.update(deltaTime);
    this.updateParticles(deltaTime);
    for (const trail of this.trails) trail.update(deltaTime);
    this.trails = this.trails.filter(trail => trail.active);
  }

  getHint(): RoundHint | undefined {
    return this.hint?.active ? this.hint : undefined;
  }

  // The hit was settled when the beam was fired. Moving it never touches another word.
  private updateLasers(deltaTime: number): void {
    for (const laser of this.lasers) {
      laser.follow(this.ship.position);
      laser.update(deltaTime);
    }
  }

  private startRoundEndSequence(): void {
    this.roundCompleted = true;
    this.levelEndFlying = true;
    this.ship.setBoost(true);
    this.ship.setShield(false); // Disable shield for cinematic exit
  }
  
  private finishRoundTransition(): void {
    const ordered = this.roundDecisions.filter(
      (decision): decision is PlayedDecision & { collectionOrder: number } =>
        decision.collectionOrder !== undefined,
    );
    if (collectionOrderBonusApplies({
      ordered,
      collectedSequence: this.collectionOrderTracker,
    })) {
      const bonus = orderBonusPoints(
        ordered.map(({ collectionOrder, object }) => ({ collectionOrder, points: object.points })),
        this.gameMode,
      );
      if (bonus > 0) {
        this.addScore(bonus);
        this.recordAction({
          round: this.roundIndex, base: this.currentItem?.base.word ?? '',
          word: 'Reihenfolge', event: 'order', points: bonus,
        });
        const centerPos = { x: this.config.screenWidth / 2, y: this.config.screenHeight / 2 };
        this.particles.push(createFloatingText(centerPos, `Reihenfolge +${bonus}`, '#FFD700', 40));
      }
    }

    console.log('🏁 Round Complete | Round Score:', this.roundScore);
    const results = this.settledResults();
    const perfect = results !== null && isPerfectRound(results);
    
    // Flush events before round completion callback
    this.flushEvents();
    
    this.onRoundComplete?.(this.roundScore, perfect);
  }

  private updateSpawning(): void {
    for (const entry of this.spawnQueue) {
      if (!entry.spawned && this.elapsedTime >= entry.spawnTime) {
        this.spawnObject(entry);
        entry.spawned = true;
      }
    }
  }

  private spawnObject(entry: SpawnEntry): void {
    const { type, entry: data } = entry;
    const colorCoded = data.colorCoded;
    const speedMultiplier = data.speedMultiplier;
    const isLernmodus = this.gameMode === 'lernmodus';
    const isZenMode = data.isZenMode ?? false;
    
    const rim: Rim | undefined = data.rim;
    const position: Vector2 = { x: entry.x ?? this.config.screenWidth / 2, y: this.spawnTop() };
    if (type === 'correct') {
      const obj = new CorrectObject(position, data, colorCoded, speedMultiplier, this.config.baseSpeed, isLernmodus, isZenMode, rim);
      this.enter(obj, data.comeback === true, isZenMode);
      console.log('✅ Spawned CORRECT:', data.entry.word, 'at', position, '| Zen:', isZenMode);
    } else {
      const obj = new DistractorObject(position, data, colorCoded, speedMultiplier, this.config.baseSpeed, isLernmodus, isZenMode, rim);
      this.enter(obj, data.comeback === true, isZenMode);
      console.log('❌ Spawned DISTRACTOR:', data.entry.word, 'at', position, '| Zen:', isZenMode);
    }
  }

  private enter(obj: CorrectObject | DistractorObject, comeback: boolean, still: boolean): void {
    obj.fitHitBox(this.config.screenWidth);
    if (still && obj.hitBox) {
      const taken = this.objects.flatMap(other => other.hitBox ? [{ ...other.position, ...other.hitBox }] : []);
      obj.position = placeStill(obj.hitBox, taken, {
        width: this.config.screenWidth, top: 80, bottom: this.config.screenHeight * (2 / 3) - 30,
      });
    }
    if (comeback && this.gameMode === 'shooter' && !this.hinted) this.comebacks.add(obj);
    this.objects.push(obj);
    this.trackPlayed(obj);
  }

  /** The player had this word wrong last time and has just got it right. */
  private praise(obj: CorrectObject | DistractorObject, offset: number): void {
    if (!this.comebacks.has(obj)) return;
    this.particles.push(...createPraise({ x: obj.position.x, y: obj.position.y + offset }));
  }

  private trackPlayed(object: CorrectObject | DistractorObject): void {
    if (object instanceof CorrectObject) {
      this.roundDecisions.push({
        object,
        word: object.word,
        role: 'correct',
        itemUuid: object.entry.uuid,
        collectionOrder: object.collectionOrder,
      });
      return;
    }
    this.roundDecisions.push({
      object,
      word: object.word,
      role: 'distractor',
      itemUuid: object.entry.uuid,
    });
  }

  private settledResults(): RoundResult[] | null {
    const results: RoundResult[] = [];
    for (const decision of this.roundDecisions) {
      if (!decision.result) return null;
      results.push(decision.result);
    }
    return results;
  }

  private isSettled(object: CorrectObject | DistractorObject): boolean {
    return this.roundDecisions.find(decision => decision.object === object)?.result !== undefined;
  }

  /** The first concluding result sticks. Later pairs in the same frame do not score again. */
  private settle(object: CorrectObject | DistractorObject, result: RoundResult): boolean {
    const decision = this.roundDecisions.find(item => item.object === object);
    if (!decision || decision.result) return false;
    decision.result = result;
    if (result === 'correct_shot' || result === 'distractor_hit_ship' ||
        result === 'distractor_hit_shield' || result === 'distractor_hit_base' ||
        result === 'distractor_missed') {
      this.laserUpgrade = applyLaserError(this.laserUpgrade);
    }
    return true;
  }

  private handleCollisions(): void {
    const allObjects: GameObject[] = [this.ship, this.base, ...this.objects];
    const pairs = this.collisionSystem.checkCollisions(allObjects);
    
    // Track which distractors have already hit base to avoid double-processing
    const processedDistractors = new Set<DistractorObject>();
    
    for (const { objA, objB } of pairs) {
      // Pairs are a frame snapshot. An earlier collision may have consumed the laser.
      if (!objA.active || !objB.active) continue;
      // Ship + Correct
      if ((objA === this.ship && objB instanceof CorrectObject) ||
          (objB === this.ship && objA instanceof CorrectObject)) {
        const correct = (objA instanceof CorrectObject ? objA : objB) as CorrectObject;
        this.handleCorrectCollected(correct);
      }
      
      // Ship + Distractor (only if not redirected and hasn't hit ship yet)
      if ((objA === this.ship && objB instanceof DistractorObject) ||
          (objB === this.ship && objA instanceof DistractorObject)) {
        const distractor = (objA instanceof DistractorObject ? objA : objB) as DistractorObject;
        if (!distractor.isRedirected && !distractor.hasHitShip) {
          this.handleDistractorHitShip(distractor);
        }
      }
    }

    // Every shot takes the lowest word in its way, which is the one the player sees first.
    for (const laser of this.lasers) {
      if (laser.beam || !laser.active) continue;
      const target = this.collisionSystem.firstShot(laser, this.shotTargets());
      if (!target) continue;
      if (target instanceof CorrectObject) this.handleCorrectShot(target);
      else this.handleDistractorShot(target);
      laser.destroy();
    }
    
    // Check all distractors for base platform collision (separate from radius-based collision)
    for (const obj of this.objects) {
      if (obj instanceof DistractorObject && !obj.isRedirected && !processedDistractors.has(obj)) {
        if (this.isDistractorHittingBasePlatform(obj)) {
          processedDistractors.add(obj);
          this.handleDistractorHitBase(obj);
        }
      }
    }
  }

  private handleCorrectCollected(correct: CorrectObject): void {
    if (!this.settle(correct, 'collected')) return;
    const finalPoints = scoreCorrectCollection({
      mode: this.gameMode,
      colorCoded: correct.colorCoded,
      basePoints: correct.points,
      reactionTimeSeconds: correct.getReactionTime(),
    }).points;
    this.addScore(finalPoints);
    this.creditLaser(finalPoints, correct.colorCoded);
    
    // Log event
    this.logGameEvent('correct_collected', correct, finalPoints);
    
    this.particles.push(createFloatingText(correct.position, `+${finalPoints}`, '#00ff88', 24));
    this.praise(correct, -45);

    const streakStep = streakAfterCorrect(this.streak, this.ship.isShielded);
    this.streak = streakStep.streak;
    console.log(`🔥 Streak: ${this.streak}/5 | Shielded: ${this.ship.isShielded}`);
    if (streakStep.activateShield) {
        console.log('🛡️ STREAK REACHED! Activating Shield!');
        this.ship.setShield(true);
        this.particles.push(createFloatingText(this.ship.position, "Schild aktiv", "#44ff44", 30));
    }
    
    // Track collection order
    if (correct.collectionOrder !== undefined) {
      this.collectionOrderTracker.push(correct.collectionOrder);
    }
    
    if (this.scene) this.particles.push(new AccentBurst(correct.position, this.scene));
    this.particles.push(new Capture(correct.position, this.ship.position, correct.word));
    const explosion = createExplosion(correct.position, {
      result: 'correct',
      surface: 'burst',
      mode: this.gameMode,
      contentColor: correct.entry.visual.color,
    }, 25, 'collection', correct.points, 1);
    this.particles.push(...explosion);
    
    // Show feedback for correct collection if enabled
    if (this.showFeedback && this.showCorrectCollect) {
      this.onContextShow?.({
        type: 'correct_collected',
        word: correct.word,
        context: correct.context,
        pointsChange: finalPoints,
        position: { x: correct.position.x, y: correct.position.y },
        streakBroken: false
      });
      if (this.pauseOnContextMessages) {
        this.onPauseRequest?.();
      }
    }
    
    correct.destroy();
  }

  private handleCorrectShot(correct: CorrectObject): void {
    if (!this.settle(correct, 'correct_shot')) return;
    const penalty = scoreCorrectShot(correct.points).points;
    this.addScore(penalty);
    
    // Log event
    this.logGameEvent('correct_shot', correct, penalty);
    
    const broken = streakAfterMistake(this.streak);
    this.streak = broken.streak;
    
    // Invalidate collection order bonus
    this.collectionOrderTracker = [-1];
    
    // Floating Text (Negative)
    this.particles.push(createFloatingText(correct.position, `${penalty}`, '#ff4444', 24));
    
    // Show context for correct shot (error) if enabled
    if (this.showFeedback && this.showCorrectShot) {
      this.onContextShow?.({
        type: 'correct_shot',
        word: correct.word,
        context: correct.context,
        pointsChange: penalty,
        position: { x: correct.position.x, y: correct.position.y },
        streakBroken: broken.streakBroken,
        previousStreak: broken.streakBroken ? broken.previousStreak : undefined
      });
      if (this.pauseOnContextMessages) {
        this.onPauseRequest?.();
      }
    }
    
    // Spawn sad explosion (gray/white - small)
    const explosion = createExplosion(correct.position, '#aaaaaa', 8, 'correct', correct.points * 0.5, 1);
    this.particles.push(...explosion);
    
    correct.destroy();
  }

  private handleDistractorShot(distractor: DistractorObject): void {
    if (this.isSettled(distractor)) return;
    const wasRedirected = distractor.isRedirected;
    if (distractor.rim === 'double' && distractor.hitBox) {
      this.particles.push(...createRimShards(distractor.position, distractor.hitBox));
    }
    distractor.takeDamage(1);
    const isNowRedirected = distractor.isRedirected;
    const wasDestroyed = !distractor.active;

    // Only the hit that finishes the object counts. A redirect is that hit.
    if (wasDestroyed || (isNowRedirected && !wasRedirected)) {
      if (!this.settle(distractor, 'distractor_shot')) return;
      const finalPoints = scoreDistractorShot({
        mode: this.gameMode,
        colorCoded: distractor.colorCoded,
        basePoints: distractor.points,
      }).points;
      this.addScore(finalPoints);
      this.creditLaser(finalPoints, distractor.colorCoded);
      
      // Log event
      this.logGameEvent('distractor_shot', distractor, finalPoints);
      if (this.scene) this.particles.push(new AccentBurst(distractor.position, this.scene));
      
      this.particles.push(createFloatingText(distractor.position, `+${finalPoints}`, '#00ff88', 24));
      this.praise(distractor, 50);
      
      // Show feedback for distractor shot (success) if enabled
      if (this.showFeedback && this.showDistractorShot) {
        this.onContextShow?.({
          type: 'distractor_shot',
          word: distractor.word,
          context: distractor.context,
          pointsChange: finalPoints,
          position: { x: distractor.position.x, y: distractor.position.y },
          streakBroken: false
        });
        if (this.pauseOnContextMessages) {
          this.onPauseRequest?.();
        }
      }
      
      // Spawn explosion with red-orange colors - bigger, more particles, smaller particles, longer lasting
      const explosion = createExplosion(distractor.position, {
        result: 'incorrect',
        surface: 'burst',
        mode: this.gameMode,
      }, 20, 'correct', distractor.points, 1);
      this.particles.push(...explosion);
    }
  }

  private handleDistractorHitShip(distractor: DistractorObject): void {
    if (this.isSettled(distractor)) return;
    // Shield Logic - shield absorbs hit but distractor still explodes
    if (this.ship.isShielded) {
        if (!this.settle(distractor, 'distractor_hit_shield')) return;
        this.logGameEvent('distractor_hit_shield', distractor, 0);
        this.ship.setShield(false);
        this.particles.push(createFloatingText(this.ship.position, "Schild verbraucht", "#ffffff", 28));
        
        // Spawn explosion at distractor position (same as when shot)
        const explosion = createExplosion(distractor.position, {
          result: 'incorrect',
          surface: 'burst',
          mode: this.gameMode,
        }, 20, 'correct', Math.abs(distractor.points), 1);
        this.particles.push(...explosion);
        
        distractor.destroy(); // Destroy distractor on shield impact
        return;
    }   

    if (!this.settle(distractor, 'distractor_hit_ship')) return;
    // Ship takes damage (no shield)
    this.ship.takeDamage(distractor.damage);
    this.onHealthChange?.(this.ship.health);
    
    // Store previous streak before resetting
    const broken = streakAfterMistake(this.streak);
    this.streak = broken.streak;
    
    // DistractorObject normalizes signed legacy values to a magnitude.
    const penalty = -distractor.points;
    this.addScore(penalty);
    
    // Floating Text - use absolute value to ensure correct display (DB value is negative)
    const penaltyDisplay = Math.abs(distractor.points);
    this.particles.push(createFloatingText(this.ship.position, `-${penaltyDisplay}`, '#ff0000', 30));

    // Trigger distractor collision effects (flash)
    distractor.triggerCollisionEffect();
    
    // Trigger ship shake and sparks (if health < 6)
    if (this.ship.health < 6) {
      this.ship.triggerDamageEffects(this.ship.health);
    }
    
    // Spawn explosion at distractor position (same as when shot)
    const explosion = createExplosion(distractor.position, {
      result: 'incorrect',
      surface: 'burst',
      mode: this.gameMode,
    }, 20, 'correct', Math.abs(distractor.points), 1);
    this.particles.push(...explosion);
    
    // Destroy distractor after explosion
    distractor.destroy();
    
    // Log event
    this.logGameEvent('distractor_hit_ship', distractor, penalty);
    
    // Show context for distractor collision (error) if enabled
    if (this.showFeedback && this.showDistractorCollision) {
      this.onContextShow?.({
        type: 'distractor_collision',
        word: distractor.word,
        context: distractor.context,
        pointsChange: penalty,
        position: { x: distractor.position.x, y: distractor.position.y },
        streakBroken: broken.streakBroken,
        previousStreak: broken.streakBroken ? broken.previousStreak : undefined
      });
      if (this.pauseOnContextMessages) {
        this.onPauseRequest?.();
      }
    }
  }

  private handleDistractorHitBase(distractor: DistractorObject): void {
    if (!this.settle(distractor, 'distractor_hit_base')) return;
    // Base blinks/flickers when hit by distractor
    this.base.triggerBlink();
    
    // Penalty
    const penalty = -distractor.points;
    this.addScore(penalty);
    
    // Log event
    this.logGameEvent('distractor_hit_base', distractor, penalty);
    
    // Show context for distractor reaching base (error) if enabled
    if (this.showFeedback && this.showDistractorCollision) {
      this.onContextShow?.({
        type: 'distractor_reached_base',
        word: distractor.word,
        context: distractor.context,
        pointsChange: penalty,
        position: { x: distractor.position.x, y: distractor.position.y },
        streakBroken: false // Base hits don't break streak (only ship collisions)
      });
      if (this.pauseOnContextMessages) {
        this.onPauseRequest?.();
      }
    }
    
    // Spawn explosion when distractor hits base - SAME as distractor shot explosion
    const explosion = createExplosion(distractor.position, {
      result: 'incorrect',
      surface: 'burst',
      mode: this.gameMode,
    }, 20, 'correct', distractor.points, 1);
    this.particles.push(...explosion);
    
    // Destroy distractor after hitting base
    distractor.destroy();
  }

  private handleObjectReachedBase(obj: CorrectObject | DistractorObject): void {
    if (this.isSettled(obj)) return;
    if (obj instanceof CorrectObject) {
      if (!this.settle(obj, 'correct_missed')) return;
      const points = scoreCorrectReachedBase().points;
      this.addScore(points);
      this.logGameEvent('correct_reached_base', obj, points);
    } else if (obj instanceof DistractorObject) {
      // Ignore redirected distractors (they fly back up)
      if (obj.isRedirected) return;
      
      if (!this.settle(obj, 'distractor_missed')) return;
      // Distractor reached base = bad (lose points, blink base, and explode)
      const penalty = -obj.points;
      this.addScore(penalty);
      
      // Log event
      this.logGameEvent('distractor_reached_base', obj, penalty);
      this.base.triggerBlink();
      if (this.showFeedback && this.showDistractorCollision) {
        this.onContextShow?.({
          type: 'distractor_reached_base',
          word: obj.word,
          context: obj.context,
          pointsChange: penalty,
          position: { x: obj.position.x, y: obj.position.y },
          streakBroken: false
        });
        if (this.pauseOnContextMessages) {
          this.onPauseRequest?.();
        }
      }
      
      // Spawn explosion when distractor reaches base - SAME as distractor shot explosion
      const explosion = createExplosion(obj.position, {
        result: 'incorrect',
        surface: 'burst',
        mode: this.gameMode,
      }, 20, 'correct', obj.points, 1);
      this.particles.push(...explosion);
    }
  }

  // Check if distractor is hitting the base platform (not just the center point)
  private isDistractorHittingBasePlatform(distractor: DistractorObject): boolean {
    // Base platform dimensions: 80% of screen width, 70px height
    const platformWidth = this.config.screenWidth * 0.8;
    const platformHeight = 70;
    const platformX = this.base.position.x - platformWidth / 2;
    const platformY = this.base.position.y - platformHeight / 2;
    
    // Check if distractor is within platform bounds (with some tolerance)
    const tolerance = distractor.radius;
    return (
      distractor.position.x >= platformX - tolerance &&
      distractor.position.x <= platformX + platformWidth + tolerance &&
      distractor.position.y >= platformY - tolerance &&
      distractor.position.y <= platformY + platformHeight + tolerance
    );
  }

  // Rudimentäre Logging-Funktion für Statistiken
  private recordAction(action: FlightAction): void {
    this.flightActions.push(action);
    this.onAction?.(action);
  }

  private logGameEvent(
    eventType: AnswerEventType,
    obj: CorrectObject | DistractorObject,
    scoreChange: number
  ): void {
    this.recordAction({
      round: this.roundIndex, base: this.currentItem?.base.word ?? '',
      word: obj.word, context: obj.context, event: eventType, points: scoreChange,
      film: this.currentItem?.meta.tags?.includes("filmquote") ? obj.entry.source : undefined,
      level: obj.entry.level ?? this.currentItem?.level, feedbackDurationMs: 0,
      redirect: obj instanceof DistractorObject ? obj.redirect : undefined,
      speedBonus: eventType === 'correct_collected' ? Math.max(0, scoreChange - obj.points) : 0,
    });
    if (typeof window !== 'undefined' && window.parent !== window) {
      const kind = eventType.startsWith('distractor') ? 'distractor' : 'correct';
      window.parent.postMessage(
        { source: 'wordrush', type: 'hit', kind, word: obj.word, eventType },
        window.location.origin,
      );
    }
    const now = performance.now();
    const timestamp = new Date().toISOString();
    const spawnTimestamp = obj.spawnTime;
    const timeSinceSpawn = now - spawnTimestamp; // Millisekunden seit Spawn
    
    // Calculate speed from velocity
    const currentSpeed = Math.sqrt(obj.velocity.x ** 2 + obj.velocity.y ** 2);
    
    // Get user ID and session ID
    const userId = this.userId || undefined; // User UUID from Supabase
    const sessionId = this.getSessionId(); // Session ID from SessionManager
    
    // Get reaction time (Sekunden)
    const reactionTime = obj.getReactionTime();
    
    // Get item ID and UUIDs
    const itemId = this.currentItem?.id || 'unknown';
    const roundUuid = this.currentItem?.roundUuid || undefined;
    const itemUuid = obj.entry.uuid;
    const itemLevel = obj.entry.level ?? this.currentItem?.level;
    
    // Right after the hint a hit proves short-term memory only. Store it like a colour-aided
    // one, so it counts as played but never as secure. Mistakes keep their full weight.
    const gameMode: GameMode = this.hinted && (eventType === 'correct_collected' || eventType === 'distractor_shot')
      ? 'lernmodus' : this.gameMode;

    const logData = {
      // Session & User Info
      sessionId,                     // Session ID (links to session_info table)
      userId,                        // User UUID from Supabase (if logged in)
      
      // Timestamps
      timestamp,                     // ISO String mit Millisekunden
      spawnTimestamp,               // performance.now() beim Spawnen (Millisekunden)
      timeSinceSpawn,                // Millisekunden seit Spawn
      
      // Event Info
      eventType,
      gameMode,
      
      // Item Info
      itemId,                        // Round ID (z.B. "BC_001")
      roundUuid,                     // Round UUID from database (if available)
      itemUuid,                      // Item UUID from database (if available)
      itemLevel,                     // Difficulty of this answer
      word: obj.word,
      objectType: (obj instanceof CorrectObject ? 'correct' : 'distractor') as 'correct' | 'distractor',
      
      // Content Info
      chapterId: this.config.chapterId,
      themeId: this.config.themeId,
      universeId: this.config.universeId,
      
      // Position & Movement (separate columns for database)
      positionX: Math.round(obj.position.x),
      positionY: Math.round(obj.position.y),
      velocityX: Math.round(obj.velocity.x * 100) / 100,
      velocityY: Math.round(obj.velocity.y * 100) / 100,
      speed: Math.round(currentSpeed * 100) / 100,  // Aktuelle Geschwindigkeit
      objectBaseSpeed: obj.speed,   // Basis-Speed aus Entry
      
      // Gameplay Settings (from config - available without loading)
      objectSpeedMultiplier: this.config.objectSpeedMultiplier,
      objectsPerSecond: this.config.objectsPerSecond,
      maxCorrect: this.config.maxCorrect,
      maxDistractors: this.config.maxDistractors,
      isZenMode: this.config.isZenMode,
      // screenWidth/screenHeight removed - available in session_info table
      gameBaseSpeed: this.config.baseSpeed,  // Base speed from game config
      laserSpeed: this.config.laserSpeed,
      shipHealth: this.ship.health,
      shipMaxHealth: this.ship.maxHealth,
      
      // Game State
      scoreChange,                   // + oder - Punkte
      sessionScore: this.sessionScore,
      roundScore: this.roundScore,
      streak: this.streak,
      reactionTime: Math.round(reactionTime * 1000) / 1000, // Sekunden, gerundet auf 3 Dezimalen
      
      // Context (optional)
      context: obj.context,
      points: obj.points
    };
    
    // Push to event buffer instead of console.log
    this.eventBuffer.push(logData);
    if (roundUuid) {
      this.config.history?.record({
        round_uuid: roundUuid,
        item_uuid: itemUuid ?? null,
        object_type: logData.objectType,
        word: logData.word,
        event_type: eventType,
        game_mode: gameMode,
        timestamp,
      });
    }
    
    // Debug: Still log to console in development
    if (import.meta.env.DEV) {
      console.log(`📊 [STATS] ${eventType}:`, JSON.stringify(logData, null, 2));
    }
  }
  
  /**
   * Flush event buffer to Supabase database
   * Called at round end, game over, and pause
   */
  async flushEvents(): Promise<void> {
    // Early return if buffer is empty or flush already in progress
    if (this.eventBuffer.length === 0 || this.flushInProgress) {
      return;
    }
    
    // Check if Supabase is configured
    const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
    if (!supabaseUrl || supabaseUrl.includes('placeholder')) {
      console.debug('ℹ️ [ShooterEngine] Supabase not configured, clearing event buffer');
      this.eventBuffer = [];
      return;
    }
    
    this.flushInProgress = true;
    const eventsToFlush = [...this.eventBuffer]; // Copy buffer
    const eventCount = eventsToFlush.length;
    
    try {
      console.log(`💾 [ShooterEngine] Flushing ${eventCount} events to database...`);
      
      // Map events to database schema
      const dbEvents = eventsToFlush.map(event => ({
        session_id: event.sessionId,
        user_id: event.userId || null,
        timestamp: event.timestamp,
        spawn_timestamp: event.spawnTimestamp,
        time_since_spawn: event.timeSinceSpawn,
        event_type: event.eventType,
        game_mode: event.gameMode,
        item_id: event.itemId,
        round_uuid: event.roundUuid || null,
        item_uuid: event.itemUuid || null,
        item_level: event.itemLevel || null,
        word: event.word || null,
        object_type: event.objectType,
        chapter_id: event.chapterId || null,
        theme_id: event.themeId || null,
        universe_id: event.universeId || null,
        position_x: event.positionX,
        position_y: event.positionY,
        velocity_x: event.velocityX,
        velocity_y: event.velocityY,
        speed: event.speed,
        object_base_speed: event.objectBaseSpeed,
        object_speed_multiplier: event.objectSpeedMultiplier || null,
        objects_per_second: event.objectsPerSecond || null,
        max_correct: event.maxCorrect || null,
        max_distractors: event.maxDistractors || null,
        is_zen_mode: event.isZenMode || false,
        game_base_speed: event.gameBaseSpeed,
        laser_speed: event.laserSpeed,
        ship_health: event.shipHealth,
        ship_max_health: event.shipMaxHealth,
        score_change: event.scoreChange,
        session_score: event.sessionScore,
        round_score: event.roundScore,
        streak: event.streak,
        reaction_time: event.reactionTime,
        context: event.context || null,
        points: event.points || null
      }));
      
      const { error } = await supabase
        .from('game_events')
        .insert(dbEvents);
      
      if (error) {
        console.error('❌ [ShooterEngine] Failed to flush events:', error.message);
        console.error('   Error details:', error);
        // Keep events in buffer for retry (don't clear on error)
        this.flushInProgress = false;
        return;
      }
      
      // New decisions may have arrived while this batch was in flight.
      this.eventBuffer.splice(0, eventCount);
      if (!this.eventBuffer.length) progressWrites.dispatchEvent(new Event('saved'));
      this.flushInProgress = false;
      if (this.eventBuffer.length) void this.flushEvents();
      console.log(`✅ [ShooterEngine] Successfully flushed ${eventCount} events to database`);
      
    } catch (error) {
      console.error('❌ [ShooterEngine] Exception flushing events:', error);
      // Keep events in buffer for retry
      this.flushInProgress = false;
    }
  }
  
  /**
   * Get session ID from SessionManager
   * Returns empty string if SessionManager is not available
   */
  private getSessionId(): string {
    try {
      return sessionManager.getSessionId();
    } catch (error) {
      console.warn('⚠️ [ShooterEngine] Could not get session ID:', error);
      return '';
    }
  }
  
  /**
   * Public method to flush events (called from Game.tsx on pause)
   */
  public async flushEventsPublic(): Promise<void> {
    await this.flushEvents();
  }

  private addScore(points: number): void {
    console.log('💰 Adding score:', points, '| Round:', this.roundScore, '→', this.roundScore + points, '| Session:', this.sessionScore, '→', this.sessionScore + points);
    this.roundScore += points;
    this.sessionScore += points;
    this.onScoreChange?.(this.sessionScore);
  }

  private isRoundComplete(): boolean {
    const allSpawned = this.spawnQueue.every(entry => entry.spawned);
    
    return allSpawned && (this.objects.length === 0 || (!this.isLastRoundOfChapter &&
      this.objects.every(obj => obj instanceof DistractorObject && obj.isRedirected)));
  }


  private gameOver(): void {
    this.gameOverTriggered = true;
    console.log('💀 ShooterEngine: Game Over triggered (will only be called once)');
    
    // Flush all remaining events before game over
    this.flushEvents();
    
    this.onGameOver?.();
  }

  private creditLaser(points: number, colorCoded: boolean): void {
    const wasActive = this.laserUpgrade.active;
    this.laserUpgrade = applyLaserCredit(this.laserUpgrade, points, this.gameMode === 'lernmodus' || colorCoded);
    if (!wasActive && this.laserUpgrade.active) {
      this.particles.push(createFloatingText(this.ship.position, 'LASER ONLINE', '#67e8f9', 26));
    }
  }

  getLaserCharge(): { fraction: number; active: boolean } {
    return { fraction: this.laserUpgrade.charge / LASER_THRESHOLD, active: this.laserUpgrade.active };
  }

  // Shooting
  shoot(): void {
    if (this.hint?.active || !this.ship.canShoot() || this.roundCompleted || this.gameOverTriggered || this.levelEndFlying) return;
    if (this.laserUpgrade.active) {
      const origin = { ...this.ship.position };
      const target = firstLaserTarget(origin, this.shotTargets());
      const strength = this.laserUpgrade.charge / LASER_THRESHOLD;
      this.lasers.push(new Laser(origin, { x: 0, y: -1 }, 0, this.config.laserChoice ?? beamColor(this.scene) ?? this.config.laserColor,
        { endX: target && origin.x, endY: target?.y ?? 0, strength }));
      this.ship.shoot();
      if (target?.target instanceof CorrectObject) this.handleCorrectShot(target.target);
      else if (target?.target instanceof DistractorObject) this.handleDistractorShot(target.target);
      return;
    }
    
    // Laser flies ONLY vertically upward (toward where objects come from)
    const direction: Vector2 = {
      x: 0,
      y: -1  // Always straight up
    };
    
    const laser = new Laser(
      { ...this.ship.position },
      direction,
      this.config.laserSpeed,
      this.config.laserChoice ?? beamColor(this.scene) ?? this.config.laserColor
    );
    
    this.lasers.push(laser);
    this.ship.shoot();
  }

  private shotTargets(): (CorrectObject | DistractorObject)[] {
    return this.objects.filter(obj =>
      obj.active && !this.isSettled(obj) && (!(obj instanceof DistractorObject) || !obj.isRedirected));
  }

  // Getters
  getStreak(): number {
    return this.streak;
  }

  getShip(): Ship {
    return this.ship;
  }

  getBase(): BaseEntity {
    return this.base;
  }

  getObjects(): (CorrectObject | DistractorObject)[] {
    return this.objects;
  }

  getLasers(): Laser[] {
    return this.lasers;
  }

  // Update particles separately (can be called during transitions)
  updateParticles(deltaTime: number): void {
    for (const particle of this.particles) {
      particle.update(deltaTime);
    }
    // Clean up inactive particles
    this.particles = this.particles.filter(p => p.isActive);
  }

  getParticles(): Particle[] {
    return this.particles;
  }

  getSessionScore(): number {
    return this.sessionScore;
  }

  getRoundScore(): number {
    return this.roundScore;
  }

  getSpawnSchedule(): readonly { word: string; spawnTime: number }[] {
    return this.spawnQueue.map(entry => ({
      word: typeof entry.entry.entry?.word === 'string' ? entry.entry.entry.word : '',
      spawnTime: entry.spawnTime,
    }));
  }

  getRoundDecisions(): readonly RoundDecisionView[] {
    return this.roundDecisions.map(decision => ({
      object: decision.object,
      word: decision.word,
      role: decision.role,
      itemUuid: decision.itemUuid,
      result: decision.result,
      kind: decision.result ? decisionClass(decision.result) : undefined,
    }));
  }

  // Event handlers
  setOnScoreChange(callback: (score: number) => void): void {
    this.onScoreChange = callback;
  }

  setOnContextShow(callback: (data: ContextEventData) => void): void {
    this.onContextShow = callback;
  }

  setOnHealthChange(callback: (health: number) => void): void {
    this.onHealthChange = callback;
  }

  setOnRoundComplete(callback: (score: number, perfect: boolean) => void): void {
    this.onRoundComplete = callback;
  }

  setOnGameOver(callback: () => void): void {
    this.onGameOver = callback;
  }

  setOnPauseRequest(callback: () => void): void {
    this.onPauseRequest = callback;
  }

  setContextMessageSettings(
    showFeedback: boolean,
    showCorrectShot: boolean,
    showDistractorCollision: boolean,
    showCorrectCollect: boolean,
    showDistractorShot: boolean,
    pauseOnMessages: boolean
  ): void {
    this.showFeedback = showFeedback;
    this.showCorrectShot = showCorrectShot;
    this.showDistractorCollision = showDistractorCollision;
    this.showCorrectCollect = showCorrectCollect;
    this.showDistractorShot = showDistractorShot;
    this.pauseOnContextMessages = pauseOnMessages;
  }
}

