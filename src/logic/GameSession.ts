import { GameLoop } from '@/core/GameLoop';
import { Renderer } from '@/core/Renderer';
import { ShooterEngine } from '@/logic/ShooterEngine';
import { LearningStateManager } from '@/logic/LearningStateManager';
import { localProgressProvider } from '@/infra/providers/LocalProgressProvider';
import { Starfield } from '@/effects/Starfield';
import { NebulaCloud } from '@/effects/NebulaCloud';
import { ObjectTrail } from '@/effects/ObjectTrail';
import { calculateMaxPossibleScore } from '@/utils/ScoreCalculator';
import { recordsForRound } from '@/logic/learningRules';
import { mapAnimationIntensity, mapObjectSpeed, mapSpawnRate, getHealthForPreset } from '@/config/gameplayPresets';
import { CorrectObject } from '@/entities/CorrectObject';
import { DistractorObject } from '@/entities/DistractorObject';
import type { Universe, Theme, Item } from '@/types/content.types';
import type { ContextEventData, GameMode, Vector2 } from '@/types/game.types';
import type { GameplaySettings } from '@/types/progress.types';
import { syncCanvasCssSize } from '@/core/canvasSurface';
import config from '@/config/config.json';

export interface HudSnapshot {
  score: number;
  scoreAnimation: 'none' | 'gain' | 'loss';
  health: number;
  maxHealth: number;
  healthBlink: boolean;
  currentItemIndex: number;
  itemCount: number;
  roundScore: number;
  roundMaxScore: number;
  roundTransition: boolean;
  contextText: string;
  contextVisible: boolean;
  contextEvent: ContextEventData | null;
  warningText: string;
  warningBlinks: number;
  gameOver: boolean;
  chapterComplete: boolean;
  finalScore: number;
  paused: boolean;
  pausedByContext: boolean;
}

export interface TouchPoint {
  id: number;
  x: number;
  y: number;
}

export interface GameSessionOptions {
  universe: Universe;
  theme: Theme;
  chapterId: string;
  mode: GameMode;
  items: Item[];
  startItemId?: string;
  userId?: string;
  learningManager: LearningStateManager;
  currentChapterIndex: number;
  totalChapters: number;
}

const DEFAULT_SETTINGS: GameplaySettings = {
  preset: 'medium',
  objectSpeed: 50,
  spawnRate: 50,
  maxCorrect: 5,
  maxDistractors: 5,
  animationIntensity: 7,
  showFeedback: true,
  showCorrectShot: true,
  showDistractorCollision: true,
  showCorrectCollect: false,
  showDistractorShot: false,
  pauseOnContextMessages: false,
};

function emptyHud(itemCount: number, index: number): HudSnapshot {
  return {
    score: 0,
    scoreAnimation: 'none',
    health: 10,
    maxHealth: 10,
    healthBlink: false,
    currentItemIndex: index,
    itemCount,
    roundScore: 0,
    roundMaxScore: 0,
    roundTransition: false,
    contextText: '',
    contextVisible: false,
    contextEvent: null,
    warningText: '',
    warningBlinks: 0,
    gameOver: false,
    chapterComplete: false,
    finalScore: 0,
    paused: false,
    pausedByContext: false,
  };
}

/**
 * One play of a chapter. Owns the loop, the engine, and the HUD snapshot.
 * A score change updates the snapshot. It does not build another loop.
 */
export class GameSession {
  private readonly options: GameSessionOptions;
  private hud: HudSnapshot;
  private listener?: (snapshot: HudSnapshot) => void;
  private engine: ShooterEngine | null = null;
  private renderer: Renderer | null = null;
  private loop: GameLoop | null = null;
  private starting: Promise<void> | null = null;
  private stopped = false;
  private gameOver = false;
  private starfield: Starfield | null = null;
  private nebula: NebulaCloud | null = null;
  private trails: ObjectTrail | null = null;
  private parallax = 0;
  private animationSpeed = 1;
  private mouse: Vector2 | null = null;
  private touch: Vector2 | null = null;
  private touchOffset: Vector2 | null = null;
  private primaryTouchId: number | null = null;
  private fireHeld = false;
  private introTimer: ReturnType<typeof setTimeout> | null = null;
  private warningTimer: ReturnType<typeof setTimeout> | null = null;
  private scoreTimer: ReturnType<typeof setTimeout> | null = null;
  private healthTimer: ReturnType<typeof setTimeout> | null = null;
  private roundTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(options: GameSessionOptions) {
    this.options = options;
    const index = startIndex(options.items, options.startItemId);
    this.hud = emptyHud(options.items.length, index);
  }

  subscribe(listener: (snapshot: HudSnapshot) => void): () => void {
    this.listener = listener;
    listener({ ...this.hud });
    return () => {
      if (this.listener === listener) this.listener = undefined;
    };
  }

  start(canvas: HTMLCanvasElement): Promise<void> {
    if (this.starting) return this.starting;
    this.starting = this.startOnce(canvas);
    return this.starting;
  }

  stop(): void {
    this.stopped = true;
    this.loop?.stop();
    this.clearTimers();
  }

  syncSurface(width: number, height: number): void {
    const renderer = this.renderer;
    if (!renderer) return;
    renderer.resize(width, height);
    this.engine?.resize(width, height);
    this.starfield?.resize(width, height);
    this.nebula?.resize(width, height);
  }

  setMouse(x: number, y: number): void {
    this.mouse = { x, y };
  }

  shoot(): void {
    this.engine?.shoot();
  }

  setFireHeld(held: boolean): void {
    this.fireHeld = held;
  }

  touchStart(points: TouchPoint[]): void {
    if (!this.engine || points.length === 0) return;
    const first = points[0];
    const isNew = this.primaryTouchId === null || this.primaryTouchId !== first.id;
    if (isNew) {
      const ship = this.engine.getShip().position;
      this.touchOffset = { x: ship.x - first.x, y: ship.y - first.y };
      this.primaryTouchId = first.id;
      this.touch = { x: first.x + this.touchOffset.x, y: first.y + this.touchOffset.y };
    }
    if (points.length > 1) this.engine.shoot();
  }

  touchMove(points: TouchPoint[]): void {
    if (!this.engine || points.length === 0) return;
    const point = points.find(entry => entry.id === this.primaryTouchId) ?? points[0];
    if (!this.touchOffset || this.primaryTouchId !== point.id) {
      const ship = this.engine.getShip().position;
      this.touchOffset = { x: ship.x - point.x, y: ship.y - point.y };
      this.primaryTouchId = point.id;
    }
    this.touch = { x: point.x + this.touchOffset.x, y: point.y + this.touchOffset.y };
  }

  touchEnd(remaining: TouchPoint[]): void {
    const primaryAlive = remaining.some(point => point.id === this.primaryTouchId);
    if (!primaryAlive || remaining.length === 0) {
      this.touch = null;
      this.touchOffset = null;
      this.primaryTouchId = null;
    }
  }

  togglePause(): void {
    this.setPaused(!this.hud.paused);
  }

  setPaused(paused: boolean): void {
    if (this.hud.pausedByContext || this.hud.gameOver || this.hud.chapterComplete) return;
    if (this.hud.paused === paused) return;
    this.hud.paused = paused;
    this.emit();
    if (paused) {
      this.engine?.flushEventsPublic().catch(error => {
        console.warn('⚠️ [Game] Failed to flush events on pause:', error);
      });
    }
  }

  dismissContext(): void {
    this.clearIntroTimer();
    this.clearWarningTimer();
    this.hud.pausedByContext = false;
    this.hud.paused = false;
    this.hud.warningText = '';
    this.hud.warningBlinks = 0;
    this.hud.contextVisible = false;
    this.hud.contextEvent = null;
    this.emit();
  }

  prepareNextChapter(): void {
    this.hud.chapterComplete = false;
    this.hud.currentItemIndex = 0;
    this.emit();
  }

  private async startOnce(canvas: HTMLCanvasElement): Promise<void> {
    if (this.stopped || this.options.items.length === 0) return;
    const settings = await localProgressProvider.getUISettings();
    if (this.stopped || this.loop) return;
    const gameplay = settings.gameplaySettings ?? DEFAULT_SETTINGS;
    const objectSpeedMultiplier = mapObjectSpeed(gameplay.objectSpeed);
    const objectsPerSecond = mapSpawnRate(gameplay.spawnRate);
    this.animationSpeed = mapAnimationIntensity(gameplay.animationIntensity);
    const health = getHealthForPreset(gameplay.preset);

    syncCanvasCssSize(canvas);

    const renderer = new Renderer(canvas);
    this.renderer = renderer;
    const themeColors = [
      this.options.theme.colorPrimary || '#4a90e2',
      this.options.theme.colorAccent || '#7bb3f0',
      '#8e44ad',
    ];
    this.starfield = new Starfield(canvas.width, canvas.height, 150);
    this.nebula = new NebulaCloud(canvas.width, canvas.height, 2, themeColors);
    this.trails = new ObjectTrail();

    const { universe, theme } = this.options;
    const laserColor = theme.laserColor || universe.laserColor || '#4a90e2';
    const engine = new ShooterEngine({
      screenWidth: canvas.width,
      screenHeight: canvas.height,
      baseSpeed: config.gameplay.baseSpeed,
      shipConfig: {
        health,
        maxHealth: health,
        radius: config.collision.shipRadius,
        smoothFactor: config.gameplay.shipSmoothFactor,
        maxSpeed: config.gameplay.shipSpeed,
        shotCooldown: config.gameplay.laserCooldown,
        shipSkin: normalizeShipSkin(theme.shipSkin || universe.shipSkin),
      },
      laserSpeed: config.gameplay.laserSpeed,
      laserColor,
      objectSpeedMultiplier,
      objectsPerSecond,
      maxCorrect: gameplay.maxCorrect,
      maxDistractors: gameplay.maxDistractors,
      isZenMode: gameplay.preset === 'zen',
      userId: this.options.userId,
      chapterId: this.options.chapterId,
      themeId: theme.id,
      universeId: universe.id,
    }, this.options.mode);

    engine.setContextMessageSettings(
      gameplay.showFeedback ?? true,
      gameplay.showCorrectShot ?? true,
      gameplay.showDistractorCollision ?? true,
      gameplay.showCorrectCollect ?? false,
      gameplay.showDistractorShot ?? false,
      gameplay.pauseOnContextMessages ?? false,
    );
    engine.setOnScoreChange(score => this.onScore(score));
    engine.setOnHealthChange(next => this.onHealth(next));
    engine.setOnContextShow(data => this.showContext(data));
    engine.setOnRoundComplete((score, perfect) => this.onRoundComplete(score, perfect));
    engine.setOnGameOver(() => this.onGameOver());
    engine.setOnPauseRequest(() => undefined);
    this.engine = engine;
    this.hud.maxHealth = health;
    this.onHealth(health);
    if (this.stopped) return;

    this.loadRound(this.hud.currentItemIndex);
    this.loop = new GameLoop(
      deltaTime => this.update(deltaTime),
      () => this.render(),
    );
    this.loop.start();
  }

  private update(deltaTime: number): void {
    const engine = this.engine;
    if (!engine || this.hud.paused || this.hud.pausedByContext) return;
    if (!this.hud.roundTransition) {
      engine.update(deltaTime, this.touch || this.mouse);
      if (this.fireHeld) engine.shoot();
    } else {
      engine.updateParticles(deltaTime);
    }

    this.parallax += deltaTime * 20 * this.animationSpeed;
    const anim = this.animationSpeed;
    if (this.starfield && anim > 0) {
      this.starfield.setSpeedMultiplier((1 + this.hud.score / 2000) * anim);
      this.starfield.update(deltaTime);
    }
    if (this.nebula && anim > 0) {
      this.nebula.setSpeedMultiplier(anim);
      this.nebula.update(deltaTime);
    }
    if (!this.trails) return;
    this.trails.update(deltaTime);
    if (this.hud.roundTransition) return;
    for (const obj of engine.getObjects()) {
      if (!obj.active) continue;
      const speed = Math.hypot(obj.velocity.x, obj.velocity.y);
      if (speed <= 10) continue;
      const label = trailLabel(obj);
      const estimatedWidth = Math.max(30, (label.word.length || 5) * label.fontSize * 0.65);
      this.trails.spawnTrail(obj.position, obj.velocity, '#ffaa44', 'sparkle', estimatedWidth);
    }
  }

  private render(): void {
    const renderer = this.renderer;
    const engine = this.engine;
    if (!renderer || !engine) return;
    const { theme, universe, chapterId } = this.options;
    const actualChapterId = chapterId.includes(':') ? chapterId.split(':')[1] : chapterId;
    const background = theme.chapters[actualChapterId]?.backgroundGradient
      || theme.backgroundGradient
      || universe.backgroundGradient;
    renderer.renderGradientBackground(background);
    const layer1 = background[0] || '#0f1038';
    const layer2 = background[1] || background[0] || '#272963';
    renderer.setBackgroundColor(layer1);
    renderer.renderParallaxLayer(this.parallax * 1.5, layer1, 0.3);
    renderer.renderParallaxLayer(this.parallax, layer2, 0.2);
    this.nebula?.render(renderer);
    this.starfield?.render(renderer);
    engine.getBase().render(renderer);
    this.trails?.render(renderer);
    for (const obj of engine.getObjects()) obj.render(renderer);
    for (const laser of engine.getLasers()) laser.render(renderer);
    for (const particle of engine.getParticles()) particle.render(renderer);
    engine.getShip().render(renderer);
  }

  private loadRound(index: number): void {
    const engine = this.engine;
    if (!engine) return;
    this.touch = null;
    this.touchOffset = null;
    this.primaryTouchId = null;
    const { items } = this.options;
    if (index >= items.length) {
      this.hud.finalScore = engine.getSessionScore();
      this.hud.chapterComplete = true;
      this.emit();
      this.loop?.stop();
      return;
    }
    const item = items[index];
    const learningState = this.options.learningManager.getState(item.id);
    engine.loadRound(item, learningState, index === items.length - 1, index);
    this.hud.currentItemIndex = index;
    this.emit();
    if (item.introText) this.showContext(item.introText);
  }

  private onRoundComplete(roundScore: number, perfect: boolean): void {
    const engine = this.engine;
    const item = this.options.items[this.hud.currentItemIndex];
    if (!engine || !item?.id) return;
    // The preset can limit the round to a subset of the chapter's answers.
    const played = engine.getRoundDecisions().map(decision => decision.object);
    const maxScore = calculateMaxPossibleScore({
      correct: played.filter((obj): obj is CorrectObject => obj instanceof CorrectObject).map(obj => obj.entry),
      distractors: played.filter((obj): obj is DistractorObject => obj instanceof DistractorObject).map(obj => obj.entry),
    }, this.options.mode);
    for (const record of recordsForRound(perfect, roundScore)) {
      if (record.kind === 'attempt') this.options.learningManager.recordAttempt(item.id, record.success);
      else this.options.learningManager.recordItemScore(item.id, record.score);
    }
    this.hud.roundMaxScore = maxScore;
    this.hud.roundScore = roundScore;
    localProgressProvider.updateChapterProgress(this.options.theme.id, this.options.chapterId, {
      levelsPlayed: this.hud.currentItemIndex + 1,
      levelsTotal: this.options.items.length,
      score: engine.getSessionScore(),
    });
    const nextIndex = this.hud.currentItemIndex + 1;
    this.hud.roundTransition = true;
    this.emit();
    if (this.roundTimer) clearTimeout(this.roundTimer);
    this.roundTimer = setTimeout(() => {
      this.hud.roundTransition = false;
      if (this.gameOver || this.stopped) {
        this.emit();
        return;
      }
      this.loadRound(nextIndex);
    }, 10);
  }

  private onGameOver(): void {
    if (this.gameOver) return;
    this.gameOver = true;
    this.hud.finalScore = this.hud.score;
    this.hud.gameOver = true;
    this.emit();
    this.loop?.stop();
  }

  private onScore(score: number): void {
    const previous = this.hud.score;
    this.hud.score = score;
    if (score > previous) this.hud.scoreAnimation = 'gain';
    else if (score < previous) this.hud.scoreAnimation = 'loss';
    this.emit();
    if (this.scoreTimer) clearTimeout(this.scoreTimer);
    this.scoreTimer = setTimeout(() => {
      this.hud.scoreAnimation = 'none';
      this.emit();
    }, 300);
  }

  private onHealth(health: number): void {
    const previous = this.hud.health;
    this.hud.health = health;
    if (health < previous) {
      this.hud.healthBlink = true;
      if (this.healthTimer) clearTimeout(this.healthTimer);
      this.healthTimer = setTimeout(() => {
        this.hud.healthBlink = false;
        this.emit();
      }, 500);
    }
    this.emit();
  }

  private showContext(data: ContextEventData | string): void {
    this.clearIntroTimer();
    if (typeof data === 'string') {
      this.hud.contextText = data;
      this.hud.contextVisible = true;
      this.hud.warningText = data;
      this.hud.warningBlinks = 6;
      this.emit();
      this.scheduleWarning();
      this.introTimer = setTimeout(() => {
        this.hud.contextVisible = false;
        this.hud.warningText = '';
        this.hud.warningBlinks = 0;
        this.introTimer = null;
        this.emit();
      }, 3000);
      return;
    }
    this.hud.contextEvent = data;
    this.hud.pausedByContext = true;
    this.emit();
  }

  private scheduleWarning(): void {
    this.clearWarningTimer();
    const tick = (): void => {
      this.warningTimer = setTimeout(() => {
        if (this.stopped || this.hud.warningBlinks <= 0) return;
        this.hud.warningBlinks = Math.max(0, this.hud.warningBlinks - 1);
        this.emit();
        tick();
      }, 300);
    };
    tick();
  }

  private emit(): void {
    this.listener?.({ ...this.hud });
  }

  private clearIntroTimer(): void {
    if (this.introTimer) clearTimeout(this.introTimer);
    this.introTimer = null;
  }

  private clearWarningTimer(): void {
    if (this.warningTimer) clearTimeout(this.warningTimer);
    this.warningTimer = null;
  }

  private clearTimers(): void {
    this.clearIntroTimer();
    this.clearWarningTimer();
    if (this.scoreTimer) clearTimeout(this.scoreTimer);
    if (this.healthTimer) clearTimeout(this.healthTimer);
    if (this.roundTimer) clearTimeout(this.roundTimer);
    this.scoreTimer = null;
    this.healthTimer = null;
    this.roundTimer = null;
  }
}

function startIndex(items: Item[], startItemId?: string): number {
  if (!startItemId) return 0;
  const index = items.findIndex(item => item.id === startItemId);
  return index >= 0 ? index : 0;
}

function normalizeShipSkin(shipSkin: string | undefined): string | undefined {
  if (!shipSkin || shipSkin.startsWith('/') || shipSkin.startsWith('http')) return shipSkin;
  const shipName = shipSkin.endsWith('_ship') ? shipSkin : `${shipSkin}_ship`;
  return `/assets/ships/${shipName}.svg`;
}

function trailLabel(obj: CorrectObject | DistractorObject): { word: string; fontSize: number } {
  const fontSize = 18 * (obj.entry.visual.fontSize || 1);
  if (obj instanceof DistractorObject && obj.isRedirected) {
    return { word: obj.redirect || obj.word, fontSize };
  }
  if (obj instanceof CorrectObject && obj.collectionOrder && obj.isLernmodus) {
    return { word: `${obj.collectionOrder}. ${obj.word}`, fontSize };
  }
  return { word: obj.word, fontSize };
}
