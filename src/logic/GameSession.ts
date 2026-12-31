import { HULL_SCALE } from '@/entities/Ship';
import { FlightMotion } from '@/effects/FlightMotion';
import { beamColor, sceneFor, paintAtmosphere, type Scene } from '@/effects/FlightStyle';
import { makeNotice, wordSpeed, type FlightNotice } from './flightFeedback';
import type { GameplaySettings } from '@/types/progress.types';
import { rememberFlight } from './orbitProgress';
import { advance, status, remainingGoals, startLeg, type Track } from './flightTrack';
import { AnswerHistory } from '@/infra/providers/AnswerHistory';
import { GameLoop } from '@/core/GameLoop';
import { Renderer } from '@/core/Renderer';
import { ShooterEngine, type FlightAction } from '@/logic/ShooterEngine';
import { LearningStateManager } from '@/logic/LearningStateManager';
import { localProgressProvider } from '@/infra/providers/LocalProgressProvider';
import { Starfield } from '@/effects/Starfield';
import { paintSpace } from '@/effects/DeepSpace';
import { WordLayer } from '@/core/WordLayer';
import { DistractorObject } from '@/entities/DistractorObject';
import { Boss } from '@/effects/Boss';
import { flightLook } from '@/infra/providers/hangar';
import { Speaker } from '@/infra/speech';
import { bossHealth } from '@/logic/missions';
import { recordsForRound } from '@/logic/learningRules';
import { flightLevel, mapObjectSpeed, mapSpawnRate, getHealthForPreset } from '@/config/gameplayPresets';
import type { Universe, Theme, Item } from '@/types/content.types';
import type { ContextEventData, GameMode, Vector2 } from '@/types/game.types';
import { syncCanvasCssSize, surfaceSize, surfaceRatio } from '@/core/canvasSurface';
import config from '@/config/config.json';

export interface HudSnapshot {
  score: number;
  scoreAnimation: 'none' | 'gain' | 'loss';
  health: number;
  maxHealth: number;
  healthBlink: boolean;
  streak: number;
  shielded: boolean;
  currentItemIndex: number;
  itemCount: number;
  roundScore: number;
  roundMaxScore: number;
  roundTransition: boolean;
  contextText: string;
  contextVisible: boolean;
  contextEvent: FlightNotice | null;
  gameplay?: GameplaySettings;
  gameOver: boolean;
  chapterComplete: boolean;
  finalScore: number;
  track?: Track;
  review?: readonly FlightAction[];
  paused: boolean;
  pausedByContext: boolean;
  bossDefeated?: boolean;
  /** The word is only audible right now. */
  listening?: boolean;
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
  wholePlanet?: boolean;
  /** A training mission or a repeat of mistakes. Not a run through the chapter. */
  training?: boolean;
  /** Fight the planet's boss: every right decision hits it. */
  boss?: boolean;
  /** Hide the base word and read it aloud in this language. */
  speech?: string;
}

function emptyHud(itemCount: number, index: number): HudSnapshot {
  return {
    score: 0,
    scoreAnimation: 'none',
    health: 10,
    maxHealth: 10,
    healthBlink: false,
    streak: 0,
    shielded: false,
    currentItemIndex: index,
    itemCount,
    roundScore: 0,
    roundMaxScore: 0,
    roundTransition: false,
    contextText: '',
    contextVisible: false,
    contextEvent: null,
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
  private readonly history: AnswerHistory;
  private hud: HudSnapshot;
  private listener?: (snapshot: HudSnapshot) => void;
  private engine: ShooterEngine | null = null;
  private renderer: Renderer | null = null;
  private loop: GameLoop | null = null;
  private starting: Promise<void> | null = null;
  private stopped = false;
  private gameOver = false;
  private starfield: Starfield | null = null;

  returnOrigin?: { left: number; width: number; y: number };
  private goals: (number | undefined)[] = [];
  private noticeMs = 0;
  private sinceSlowMs = Infinity;
  private pendingRound?: number;
  private boss?: Boss;
  private readonly speaker?: Speaker;
  private readonly motion = new FlightMotion();
  private motionPreference?: MediaQueryList;
  private refreshMotion = (): void => {
    const settings = this.hud.gameplay;
    const level = settings && !this.motionPreference?.matches ? flightLevel(settings, this.options.mode) : 0;
    this.motion.setLevel(level);
    if (!level) this.sweep = 0;
  };
  private scene?: Scene;
  private sweep = 0;
  private perfectSweep = false;
  private mouse: Vector2 | null = null;
  private touch: Vector2 | null = null;
  private touchOffset: Vector2 | null = null;
  private primaryTouchId: number | null = null;
  private fireHeld = false;
  private introTimer: ReturnType<typeof setTimeout> | null = null;
  private scoreTimer: ReturnType<typeof setTimeout> | null = null;
  private healthTimer: ReturnType<typeof setTimeout> | null = null;
  private roundTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(options: GameSessionOptions) {
    this.options = options;
    this.history = new AnswerHistory(options.userId);
    if (options.speech) this.speaker = new Speaker(options.speech);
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
    const track = this.hud.track;
    if (!this.stopped && track) {
      const { universe, userId, items, theme, wholePlanet } = this.options;
      const rounds = track.legs.flatMap((leg, index) => {
        const item = items[leg.index];
        if (!leg.marks.length || item.theme !== theme.id) return [];
        return [{ chapter: item.chapter, id: item.id, title: item.base.word || item.id,
          correct: leg.marks.filter(m => m === 'ok').length, played: leg.marks.length,
          fraction: (index + .5) / track.count }];
      });
      if (rounds.length) rememberFlight({ player: userId, universe: universe.id, theme: theme.id,
        rounds, wholePlanet, origin: this.returnOrigin });
    }
    this.stopped = true;
    this.speaker?.stop();
    this.motionPreference?.removeEventListener?.('change', this.refreshMotion);
    this.history.stop();
    this.loop?.stop();
    void this.engine?.flushEventsPublic();
    this.clearTimers();
  }

  syncSurface(width: number, height: number): void {
    const renderer = this.renderer;
    if (!renderer) return;
    renderer.resize(width, height);
    this.engine?.resize(width, height);
    this.starfield?.resize(width, height);
    this.motion.resize();
  }

  setMouse(x: number, y: number): void {
    this.mouse = { x, y };
  }

  shoot(): void {
    if (this.hud.paused || this.hud.pausedByContext) return;
    const hint = this.engine?.getHint();
    if (hint) hint.skip();
    else this.engine?.shoot();
  }

  setFireHeld(held: boolean): void {
    const wasHeld = this.fireHeld;
    this.fireHeld = held && !this.hud.paused && !this.hud.pausedByContext;
    // A quick tap can begin and end between two animation frames.
    if (!wasHeld && this.fireHeld) this.shoot();
  }

  touchStart(points: TouchPoint[]): void {
    if (this.hud.paused || this.hud.pausedByContext || !this.engine || points.length === 0) return;
    const first = points[0];
    const isNew = this.primaryTouchId === null || this.primaryTouchId !== first.id;
    if (isNew) {
      const ship = this.engine.getShip().position;
      this.touchOffset = { x: ship.x - first.x, y: ship.y - first.y };
      this.primaryTouchId = first.id;
      this.touch = { x: first.x + this.touchOffset.x, y: first.y + this.touchOffset.y };
    }
    if (points.length > 1) this.shoot();
  }

  touchMove(points: TouchPoint[]): void {
    if (this.hud.paused || this.hud.pausedByContext || !this.engine || points.length === 0) return;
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
    if (paused) this.releaseControls();
    this.emit();
    if (paused) {
      this.engine?.flushEventsPublic().catch(error => {
        console.warn('⚠️ [Game] Failed to flush events on pause:', error);
      });
    }
  }

  private releaseControls(): void {
    this.fireHeld = false;
    this.touchEnd([]);
  }

  expandContext(): void {
    if (!this.hud.contextEvent || this.hud.paused) return;
    this.hud.pausedByContext = true;
    this.releaseControls();
    this.emit();
  }

  dismissContext(): void {
    this.hud.pausedByContext = false;
    this.hud.contextEvent = null;
    this.sinceSlowMs = Infinity;
    this.emit();
  }

  setFeedback(gameplay: GameplaySettings): void {
    this.configureFeedback(gameplay);
    if (!this.hud.pausedByContext) this.dismissContext();
    else this.emit();
    this.persistGameplay(gameplay);
  }

  setFlightOptions(gameplay: GameplaySettings): void {
    this.hud.gameplay = gameplay;
    this.refreshMotion();
    this.emit();
    this.persistGameplay(gameplay);
  }

  private persistGameplay(gameplay: GameplaySettings): void {
    void localProgressProvider.getUISettings().then(settings =>
      localProgressProvider.saveUISettings({ ...settings, gameplaySettings: gameplay })
    ).catch(error => console.warn('Spieleinstellungen konnten nicht gespeichert werden.', error));
  }

  private configureFeedback(gameplay: GameplaySettings): void {
    this.hud.gameplay = gameplay;
    this.engine?.setContextMessageSettings(
      gameplay.showFeedback, gameplay.showCorrectShot, gameplay.showDistractorCollision,
      gameplay.showCorrectCollect, gameplay.showDistractorShot, false,
    );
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
    const gameplay = settings.gameplaySettings;
    await this.history.prepare(
      this.options.items.slice(this.hud.currentItemIndex), gameplay.maxCorrect, gameplay.maxDistractors,
    );
    if (this.stopped) return;
    const objectSpeedMultiplier = mapObjectSpeed(gameplay.objectSpeed);
    const objectsPerSecond = mapSpawnRate(gameplay.spawnRate);
    const health = getHealthForPreset(gameplay.preset);

    syncCanvasCssSize(canvas);
    const { width, height } = surfaceSize(canvas);

    const renderer = new Renderer(canvas);
    this.renderer = renderer;
    this.starfield = new Starfield(width, height);

    const { universe, theme } = this.options;
    const laserColor = theme.laserColor || universe.laserColor || '#4a90e2';
    const look = flightLook(this.options.userId);
    const engine = new ShooterEngine({
      screenWidth: width,
      screenHeight: height,
      baseSpeed: config.gameplay.baseSpeed,
      shipConfig: {
        health,
        maxHealth: health,
        radius: config.collision.shipRadius,
        smoothFactor: config.gameplay.shipSmoothFactor,
        maxSpeed: config.gameplay.shipSpeed,
        shotCooldown: config.gameplay.laserCooldown,
        shipSkin: look.shipSkin ?? normalizeShipSkin(theme.shipSkin || universe.shipSkin),
      },
      laserSpeed: config.gameplay.laserSpeed,
      laserColor,
      laserChoice: look.laserColor,
      objectSpeedMultiplier,
      objectsPerSecond,
      maxCorrect: gameplay.maxCorrect,
      maxDistractors: gameplay.maxDistractors,
      isZenMode: gameplay.preset === 'zen',
      userId: this.options.userId,
      history: this.history,
      training: this.options.training,
      // A listening round must not show the answers to a word nobody has heard yet.
      blinkHint: gameplay.blinkHint && !this.options.speech,
      chapterId: this.options.chapterId,
      themeId: theme.id,
      universeId: universe.id,
    }, this.options.mode);

    if (this.options.boss) {
      this.boss = new Boss(bossHealth(this.options.items, gameplay.maxCorrect, gameplay.maxDistractors),
        theme.colorAccent || '#ff9fb1');
    }
    this.goals = remainingGoals(this.options.items, this.options.mode, gameplay.maxCorrect, gameplay.maxDistractors);
    this.hud.track = { legs: [], count: this.hud.itemCount - this.hud.currentItemIndex, points: 0, speed: 0 };
    rememberFlight(undefined);
    engine.onAction = action => {
      if (!this.hud.track || this.stopped) return;
      if (status(action.event) === 'ok') {
        this.motion.hit();
        this.boss?.hit();
      }
      this.hud.track = advance(this.hud.track, action);
      this.emit();
    };
    engine.setOnScoreChange(score => this.onScore(score));
    engine.setOnHealthChange(next => this.onHealth(next));
    engine.setOnContextShow(data => this.showContext(data));
    engine.setOnRoundComplete((score, perfect) => this.onRoundComplete(score, perfect));
    engine.setOnGameOver(() => this.onGameOver());
    engine.setOnPauseRequest(() => undefined);
    this.engine = engine;
    this.configureFeedback(gameplay);
    this.motionPreference = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    this.motionPreference?.addEventListener?.('change', this.refreshMotion);
    this.refreshMotion();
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
    this.boss?.update(deltaTime);
    if (this.pendingRound !== undefined) {
      const index = this.pendingRound;
      this.pendingRound = undefined;
      this.hud.roundTransition = false;
      this.loadRound(index);
      if (this.hud.chapterComplete) return;
    }
    this.sinceSlowMs += deltaTime * 1000;
    if (this.hud.contextEvent) {
      this.noticeMs -= deltaTime * 1000;
      if (this.noticeMs <= 0) {
        this.hud.contextEvent = null;
        this.emit();
      }
    }
    if (!this.hud.roundTransition) {
      engine.update(deltaTime, this.touch || this.mouse, wordSpeed(this.sinceSlowMs));
      if (this.fireHeld) engine.shoot();
      const shielded = engine.getShip().isShielded;
      const streak = engine.getStreak();
      if (this.hud.streak !== streak || this.hud.shielded !== shielded) {
        this.hud.streak = streak;
        this.hud.shielded = shielded;
        this.emit();
      }
    } else {
      engine.updateParticles(deltaTime);
    }

    this.sweep = Math.max(0, this.sweep - deltaTime * 2.2);
    const ship = engine.getShip();
    const width = this.renderer?.getWidth() ?? 0;
    this.motion.update(deltaTime, ship.position.x, width, this.hud.streak, ship.isBoosting);
  }

  private render(): void {
    const renderer = this.renderer;
    const engine = this.engine;
    if (!renderer || !engine) return;
    const { theme, universe, chapterId } = this.options;
    const activeChapter = this.options.items[this.hud.currentItemIndex]?.chapter;
    const actualChapterId = activeChapter || (chapterId.includes(':') ? chapterId.split(':')[1] : chapterId);
    const background = theme.chapters?.[actualChapterId]?.backgroundGradient
      || theme.backgroundGradient
      || universe.backgroundGradient;
    const accent = beamColor(this.scene) || theme.colorAccent || universe.colorAccent || '#8edfff';
    const { time, pan, strength } = this.motion;
    paintSpace(renderer.getContext(), universe.id, background?.[0] || theme.colorPrimary, time, pan);
    if (this.scene) paintAtmosphere(renderer.getContext(), this.scene, time, pan);
    renderer.setBackgroundColor('#070d20');
    this.starfield?.render(renderer, this.motion, accent);
    const ship = engine.getShip();
    // Exhaust stays behind the base word and every falling answer.
    if (ship.isAlive() && ship.damageBlink <= 0) {
      this.motion.paintThrust(renderer.getContext(), ship.position, ship.radius, accent);
    }
    engine.getBase().render(renderer);
    if (this.sweep > 0) {
      const ctx = renderer.getContext();
      const { width, height } = surfaceSize(ctx.canvas);
      const t = 1 - this.sweep;
      const light = this.perfectSweep ? '#78ffdc' : '#9bccff';
      const x = width * (0.1 + 0.8 * t);
      ctx.save();
      ctx.globalAlpha = Math.sin(t * Math.PI) * strength;
      const pulse = ctx.createLinearGradient(x - 64, 0, x + 24, 0);
      pulse.addColorStop(0, 'transparent');
      pulse.addColorStop(0.75, light);
      pulse.addColorStop(1, 'transparent');
      ctx.fillStyle = pulse;
      ctx.fillRect(x - 64, height - 106, 88, 2);
      if (this.perfectSweep) {
        const y = height * (1 - t);
        ctx.fillStyle = light;
        ctx.shadowBlur = 12 * surfaceRatio(ctx.canvas);
        ctx.shadowColor = light;
        for (const edge of [0, width - 2]) ctx.fillRect(edge, y - 64, 2, 128);
      }
      ctx.restore();
    }
    this.boss?.paint(renderer.getContext(), renderer.getWidth(), renderer.getHeight(), strength === 0);
    const words = new WordLayer();
    // Corrections fly up behind the words and never push them aside.
    for (const trail of engine.getRedirectTrails()) trail.render(renderer);
    const flying = engine.getObjects();
    for (const obj of flying) if (obj instanceof DistractorObject && obj.isRedirected) obj.render(renderer);
    for (const obj of flying) if (!(obj instanceof DistractorObject && obj.isRedirected)) obj.render(renderer, words);
    for (const laser of engine.getLasers()) laser.render(renderer);
    for (const particle of engine.getParticles()) {
      if (strength > 0 || particle.text) particle.render(renderer);
    }
    ship.render(renderer, this.motion);
    engine.getHint()?.render(renderer.getContext(), engine.getBase().position.y, !!this.motionPreference?.matches,
      () => coveredByControls(renderer.getContext().canvas));
    const laser = engine.getLaserCharge();
    const ctx = renderer.getContext();
    const x = ship.position.x;
    const y = ship.position.y - ship.radius * HULL_SCALE - 4;
    ctx.save();
    ctx.fillStyle = '#152c40';
    ctx.fillRect(x - 24, y, 48, 4);
    ctx.fillStyle = laser.active ? '#67e8f9' : '#688fac';
    ctx.fillRect(x - 24, y, 48 * laser.fraction, 4);
    if (laser.active) {
      ctx.font = 'bold 9px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('LASER', x, y - 4);
    }
    ctx.restore();
  }

  private loadRound(index: number): void {
    const engine = this.engine;
    if (!engine) return;
    const { items } = this.options;
    if (index >= items.length || this.boss?.defeated) {
      this.speaker?.stop();
      this.hud.listening = false;
      this.hud.bossDefeated = this.boss?.defeated;
      this.hud.finalScore = engine.getSessionScore();
      this.hud.review = engine.flightActions;
      this.hud.chapterComplete = true;
      this.emit();
      this.loop?.stop();
      return;
    }
    const item = items[index];
    const learningState = this.options.learningManager.getState(item.id);
    this.sweep = this.motion.strength > 0 ? 1 : 0;
    const { theme } = this.options;
    this.scene = sceneFor(item, theme.chapters?.[item.chapter], theme.particleEffect);
    engine.loadRound(item, learningState, index === items.length - 1, index, this.scene);
    this.announce(item);
    if (this.hud.track) {
      this.hud.track = startLeg(this.hud.track, index, engine.getSpawnSchedule().length,
        engine.roundGoal, this.goals[index + 1]);
    }
    this.hud.currentItemIndex = index;
    this.emit();
    if (item.introText) this.showContext(item.introText);
  }

  /** Repeat the word of a listening round. */
  replayWord(): void {
    const item = this.options.items[this.hud.currentItemIndex];
    if (this.hud.listening && item) this.announce(item);
  }

  private announce(item: Item): void {
    const word = item.base.word;
    if (!this.speaker || !this.engine || !word) return;
    this.engine.getBase().setContent({ ...item.base, word: 'Hör genau hin …', image: undefined });
    this.hud.listening = true;
    this.speaker.speak(word, () => {
      // Without a voice the round stays playable: show the word.
      if (this.stopped || this.options.items[this.hud.currentItemIndex] !== item) return;
      this.engine?.getBase().setContent(item.base);
      this.hud.listening = false;
      this.emit();
    });
  }

  private onRoundComplete(roundScore: number, perfect: boolean): void {
    const engine = this.engine;
    const item = this.options.items[this.hud.currentItemIndex];
    if (!engine || !item?.id) return;
    if (this.hud.track) this.hud.track = advance(this.hud.track);
    for (const record of recordsForRound(perfect, roundScore)) {
      if (record.kind === 'attempt') this.options.learningManager.recordAttempt(item.id, record.success);
      else this.options.learningManager.recordItemScore(item.id, record.score);
    }
    this.hud.roundMaxScore = engine.roundGoal;
    this.hud.roundScore = roundScore;
    if (!this.options.training) void localProgressProvider.updateChapterProgress(this.options.theme.id, this.options.chapterId, {
      levelsPlayed: this.hud.currentItemIndex + 1,
      levelsTotal: this.options.items.length,
      score: engine.getSessionScore(),
    });
    this.motion.nextRound(perfect);
    this.perfectSweep = perfect;
    const nextIndex = this.hud.currentItemIndex + 1;
    this.hud.roundTransition = true;
    this.emit();
    if (this.roundTimer) clearTimeout(this.roundTimer);
    this.roundTimer = setTimeout(() => {
      if (this.hud.paused || this.hud.pausedByContext) {
        this.pendingRound = nextIndex;
        return;
      }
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
    this.speaker?.stop();
    this.hud.finalScore = this.hud.score;
    this.hud.review = this.engine?.flightActions;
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
    if (typeof data === 'string') {
      this.clearIntroTimer();
      this.hud.contextText = data;
      this.hud.contextVisible = true;
      this.emit();
      this.introTimer = setTimeout(() => {
        this.hud.contextVisible = false;
        this.introTimer = null;
        this.emit();
      }, 3000);
      return;
    }
    const actions = this.engine?.flightActions;
    const notice = makeNotice(data, actions?.[actions.length - 1]);
    // Never let success notifications overwrite a correction or replace an open reader.
    if (this.hud.pausedByContext || (this.hud.contextEvent?.error && !notice.error)) return;
    this.hud.contextEvent = notice;
    this.noticeMs = notice.durationMs;
    const mode = this.hud.gameplay?.feedbackMode;
    if (mode === 'pause') {
      this.expandContext();
      return;
    }
    if (mode === 'slow' && notice.error && this.sinceSlowMs >= 2500) this.sinceSlowMs = 0;
    this.emit();
  }

  private emit(): void {
    this.listener?.({ ...this.hud });
  }

  private clearIntroTimer(): void {
    if (this.introTimer) clearTimeout(this.introTimer);
    this.introTimer = null;
  }

  private clearTimers(): void {
    this.clearIntroTimer();
    if (this.scoreTimer) clearTimeout(this.scoreTimer);
    if (this.healthTimer) clearTimeout(this.healthTimer);
    if (this.roundTimer) clearTimeout(this.roundTimer);
    this.scoreTimer = null;
    this.healthTimer = null;
    this.roundTimer = null;
  }
}

/** The instruments grow with the notch and the fire button exists on touch only, so ask the page. */
function coveredByControls(canvas: HTMLCanvasElement): { top: number; inset: number } {
  const view = canvas.getBoundingClientRect();
  const box = (selector: string) => canvas.closest('.game-container')?.querySelector(selector)?.getBoundingClientRect();
  const hud = Math.max(0, ...['.flight-hud', '.live-track'].map(selector => (box(selector)?.bottom ?? 0) - view.top));
  const fire = box('.fire-button');
  return { top: Math.min(hud || 100, view.height / 3) + 12, inset: fire?.width ? Math.max(0, view.right - fire.left) : 0 };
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
