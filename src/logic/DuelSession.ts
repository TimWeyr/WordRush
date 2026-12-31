import config from '@/config/config.json';
import { flightLevel, getHealthForPreset, mapObjectSpeed } from '@/config/gameplayPresets';
import { syncCanvasCssSize, surfaceSize } from '@/core/canvasSurface';
import { GameLoop } from '@/core/GameLoop';
import { Renderer } from '@/core/Renderer';
import { focusedWord } from '@/core/wordFocus';
import { paintSpace } from '@/effects/DeepSpace';
import { duelMetrics, DuelView, wordAt, wordCentre, type DuelMetrics } from '@/effects/DuelView';
import { FlightMotion } from '@/effects/FlightMotion';
import { beamColor, paintAtmosphere, sceneFor, type Scene } from '@/effects/FlightStyle';
import { Starfield } from '@/effects/Starfield';
import { Laser } from '@/entities/Laser';
import { createExplosion, createFloatingText, type Particle } from '@/entities/Particle';
import { Ship } from '@/entities/Ship';
import { AnswerHistory } from '@/infra/providers/AnswerHistory';
import { DuelEventLog, duelSessionId } from '@/infra/providers/duelEvents';
import { flightLook } from '@/infra/providers/hangar';
import { localProgressProvider } from '@/infra/providers/LocalProgressProvider';
import { DuelEngine, openWords, planDuel, wantedRole, type DuelDecision, type DuelRound, type DuelTarget, type DuelWords } from './duel';
import { makeNotice } from './flightFeedback';
import { advance, startLeg } from './flightTrack';
import type { GameSessionOptions, HudSnapshot, TouchPoint } from './GameSession';
import { recordsForRound } from './learningRules';
import { rememberFlight } from './orbitProgress';
import type { FlightAction } from './ShooterEngine';
import type { GameplaySettings } from '@/types/progress.types';
import type { ContextEventData, Vector2 } from '@/types/game.types';

const KEYS: Record<string, number> = { ArrowLeft: 0, ArrowRight: 1, 1: 0, 2: 1, 3: 2, 4: 3 };

const ANNOUNCE = 1.6;

/** One flight in quiz mode: the ship stays put, every tap is a decision. */
export class DuelSession {
  returnOrigin?: { left: number; width: number; y: number };
  private readonly history: AnswerHistory;
  private readonly events = new DuelEventLog();
  private readonly actions: FlightAction[] = [];
  private readonly view = new DuelView();
  private readonly motion = new FlightMotion();
  private readonly startIndex: number;
  private hud: HudSnapshot;
  private listener?: (snapshot: HudSnapshot) => void;
  private engine?: DuelEngine;
  private renderer?: Renderer;
  private starfield?: Starfield;
  private ship?: Ship;
  private loop?: GameLoop;
  private metrics?: DuelMetrics;
  private words: DuelWords = 2;
  private target: DuelTarget = 'right';
  /** Seconds the task is still announced. The rounds wait for it. */
  private announcing = ANNOUNCE;
  private scene?: Scene;
  private starting?: Promise<void>;
  private stopped = false;
  private lasers: Laser[] = [];
  private particles: Particle[] = [];
  private pointer: Vector2 | null = null;
  private tilt = 0;
  private noticeMs = 0;
  private laserColor = '#4a90e2';
  private motionPreference?: MediaQueryList;
  private readonly timers = new Map<'score' | 'health' | 'intro', ReturnType<typeof setTimeout>>();

  constructor(private readonly options: GameSessionOptions) {
    this.history = new AnswerHistory(options.userId);
    this.startIndex = Math.max(0, options.items.findIndex(item => item.id === options.startItemId));
    this.hud = {
      score: 0, scoreAnimation: 'none', health: 10, maxHealth: 10, healthBlink: false, streak: 0, shielded: false,
      currentItemIndex: this.startIndex, itemCount: options.items.length, roundScore: 0, roundMaxScore: 0,
      roundTransition: false, contextText: '', contextVisible: false, contextEvent: null, gameOver: false,
      chapterComplete: false, finalScore: 0, paused: false, pausedByContext: false,
    };
  }

  subscribe(listener: (snapshot: HudSnapshot) => void): () => void {
    this.listener = listener;
    listener({ ...this.hud });
    return () => {
      if (this.listener === listener) this.listener = undefined;
    };
  }

  start(canvas: HTMLCanvasElement): Promise<void> {
    this.starting ??= this.startOnce(canvas);
    return this.starting;
  }

  stop(): void {
    if (this.stopped) return;
    this.stopped = true;
    this.rememberRounds();
    window.removeEventListener('keydown', this.onKey);
    this.motionPreference?.removeEventListener?.('change', this.refreshMotion);
    this.history.stop();
    this.loop?.stop();
    void this.events.flush();
    this.timers.forEach(timer => clearTimeout(timer));
  }

  syncSurface(width: number, height: number): void {
    if (!this.renderer) return;
    this.renderer.resize(width, height);
    this.starfield?.resize(width, height);
    this.motion.resize();
    this.metrics = duelMetrics(width, height, this.words);
    this.engine?.resize(this.metrics.field);
    if (this.ship) {
      this.ship.position = { ...this.metrics.ship };
      this.ship.setTarget(this.metrics.ship);
    }
  }

  setMouse(x: number, y: number): void {
    this.pointer = { x, y };
  }

  /** A click picks the word under the pointer, or at its half of the screen. */
  shoot(): void {
    const round = this.engine?.current;
    if (!this.pointer || !this.metrics || !round) return;
    this.choose(wordAt(this.metrics, round, this.pointer));
  }

  touchStart(points: TouchPoint[]): void {
    const point = points[points.length - 1];
    if (!point) return;
    this.setMouse(point.x, point.y);
    this.shoot();
  }

  choose(index: number): void {
    const { engine, metrics, ship } = this;
    if (!engine || !metrics || !ship || index < 0) return;
    if (this.hud.paused || this.hud.pausedByContext || this.hud.gameOver || this.hud.chapterComplete) return;
    if (this.announcing > 0) {
      // Whoever knows the task can tap it away.
      this.announcing = 0;
      return;
    }
    const round = engine.current;
    if (!round) return;
    const target = wordCentre(metrics, round, index);
    const choice = engine.shoot(index);
    if (!choice) return;
    // Right words are pulled in by the beam of the view, only wrong ones are shot.
    if (this.target === 'wrong') this.lasers.push(new Laser(ship.position, { x: 0, y: -1 }, 0, this.laserColor,
      { endX: target.x, endY: target.y, strength: 0.6 }));
    this.tilt = Math.atan2(target.x - ship.position.x, ship.position.y - target.y);
    if (choice.role === wantedRole(this.target)) {
      if (this.target === 'wrong') this.motion.hit();
      if (this.target === 'wrong' && !this.motionPreference?.matches) {
        this.particles.push(...createExplosion(target, '#ff9a55', 16, 'correct', Math.abs(choice.entry.points)));
      }
      this.particles.push(createFloatingText(target, '+' + Math.abs(choice.entry.points), '#a9ffec', 20));
    } else {
      this.particles.push(createFloatingText(target, '−' + Math.abs(choice.entry.points), '#ffb98a', 20));
    }
  }

  togglePause(): void {
    this.setPaused(!this.hud.paused);
  }

  setPaused(paused: boolean): void {
    if (this.hud.pausedByContext || this.hud.gameOver || this.hud.chapterComplete || this.hud.paused === paused) return;
    this.hud.paused = paused;
    this.emit();
    if (paused) void this.events.flush();
  }

  expandContext(): void {
    if (!this.hud.contextEvent || this.hud.paused) return;
    this.hud.pausedByContext = true;
    this.emit();
  }

  dismissContext(): void {
    this.hud.pausedByContext = false;
    this.hud.contextEvent = null;
    this.emit();
  }

  setFeedback(gameplay: GameplaySettings): void {
    this.hud.gameplay = gameplay;
    if (!this.hud.pausedByContext) this.hud.contextEvent = null;
    this.emit();
    this.persist(gameplay);
  }

  setFlightOptions(gameplay: GameplaySettings): void {
    this.hud.gameplay = gameplay;
    this.refreshMotion();
    this.emit();
    this.persist(gameplay);
  }

  prepareNextChapter(): void {
    this.hud.chapterComplete = false;
    this.hud.currentItemIndex = 0;
    this.emit();
  }

  // Controls of the shooter without a meaning here. The ship never moves and nothing is read aloud.
  touchMove(_points: TouchPoint[]): void {}
  touchEnd(_points: TouchPoint[]): void {}
  setFireHeld(_held: boolean): void {}
  replayWord(): void {}

  private async startOnce(canvas: HTMLCanvasElement): Promise<void> {
    const { items, userId, universe, theme } = this.options;
    if (this.stopped || !items.length) return;
    const gameplay = (await localProgressProvider.getUISettings()).gameplaySettings;
    this.words = gameplay.duelWords ?? 2;
    this.target = gameplay.duelTarget ?? 'right';
    await this.history.prepare(items.slice(this.startIndex), this.words / 2, this.words / 2);
    if (this.stopped) return;

    syncCanvasCssSize(canvas);
    const { width, height } = surfaceSize(canvas);
    this.renderer = new Renderer(canvas);
    this.starfield = new Starfield(width, height);
    const metrics = this.metrics = duelMetrics(width, height, this.words);
    const look = flightLook(userId);
    this.laserColor = look.laserColor ?? theme.laserColor ?? universe.laserColor ?? this.laserColor;
    const health = getHealthForPreset(gameplay.preset);
    this.ship = new Ship(metrics.ship, {
      health, maxHealth: health, radius: config.collision.shipRadius, smoothFactor: config.gameplay.shipSmoothFactor,
      maxSpeed: config.gameplay.shipSpeed, shotCooldown: 0,
      shipSkin: look.shipSkin ?? shipSkinPath(theme.shipSkin || universe.shipSkin),
    });
    this.hud.gameplay = gameplay;
    this.hud.health = this.hud.maxHealth = health;
    this.hud.track = { legs: [], count: items.length - this.startIndex, points: 0, speed: 0 };
    rememberFlight(undefined);
    this.motionPreference = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    this.motionPreference?.addEventListener?.('change', this.refreshMotion);
    this.refreshMotion();

    this.engine = new DuelEngine({
      items, startIndex: this.startIndex, words: this.words, target: this.target, health, field: metrics.field,
      speed: gameplay.preset === 'zen' ? 0 : mapObjectSpeed(gameplay.objectSpeed),
      plan: item => planDuel(item, this.words, {
        history: this.history.forRound(item.roundUuid), training: this.options.training }),
      onStart: round => this.onRoundStart(round),
      onDecision: decision => this.onDecision(decision),
      onSettled: round => this.onRoundSettled(round),
      onEnd: alive => this.onEnd(alive),
    });
    this.engine.begin();
    window.addEventListener('keydown', this.onKey);
    this.loop = new GameLoop(dt => this.update(dt), () => this.render());
    this.loop.start();
  }

  private readonly onKey = (event: KeyboardEvent): void => {
    const index = KEYS[event.key];
    if (index === undefined || event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
    if (this.words === 4 && event.key.startsWith('Arrow')) return;
    this.choose(index);
  };

  private readonly refreshMotion = (): void => {
    const { gameplay } = this.hud;
    this.motion.setLevel(gameplay && !this.motionPreference?.matches ? flightLevel(gameplay, 'duell') : 0);
  };

  private update(dt: number): void {
    const { engine, ship } = this;
    if (!engine || !ship || this.hud.paused || this.hud.pausedByContext) return;
    if (this.hud.contextEvent) {
      this.noticeMs -= dt * 1000;
      if (this.noticeMs <= 0) {
        this.hud.contextEvent = null;
        this.emit();
      }
    }
    if (this.announcing > 0) this.announcing -= dt;
    else engine.update(dt);
    ship.update(dt);
    for (const laser of this.lasers) laser.update(dt);
    for (const particle of this.particles) particle.update(dt);
    this.lasers = this.lasers.filter(laser => laser.active);
    this.particles = this.particles.filter(particle => particle.isActive);
    this.tilt *= Math.exp(-dt * 7);
    this.motion.update(dt, ship.position.x, this.renderer?.getWidth() ?? 0, engine.streak, false);
  }

  private render(): void {
    const { renderer, engine, ship, metrics } = this;
    if (!renderer || !engine || !ship || !metrics) return;
    const { theme, universe } = this.options;
    const ctx = renderer.getContext();
    const chapter = this.options.items[this.hud.currentItemIndex]?.chapter;
    const background = theme.chapters?.[chapter ?? '']?.backgroundGradient
      || theme.backgroundGradient || universe.backgroundGradient;
    const accent = beamColor(this.scene) || theme.colorAccent || universe.colorAccent || '#8edfff';
    paintSpace(ctx, universe.id, background?.[0] || theme.colorPrimary, this.motion.time, this.motion.pan);
    if (this.scene) paintAtmosphere(ctx, this.scene, this.motion.time, this.motion.pan);
    renderer.setBackgroundColor('#070d20');
    this.starfield?.render(renderer, this.motion, accent);
    if (this.announcing > 0) this.view.announce(ctx, metrics, this.target, Math.min(1, this.announcing / 0.2));
    else {
      this.view.paint(ctx, metrics, engine.rounds, engine.current, this.target, this.motionPreference?.matches);
      this.view.remind(ctx, metrics, this.target);
    }
    for (const laser of this.lasers) laser.render(renderer);
    for (const particle of this.particles) particle.render(renderer);
    ctx.save();
    if (!this.motionPreference?.matches) {
      ctx.translate(ship.position.x, ship.position.y);
      ctx.rotate(this.tilt);
      ctx.translate(-ship.position.x, -ship.position.y);
    }
    this.motion.paintThrust(ctx, ship.position, ship.radius, accent);
    ship.render(renderer, this.motion);
    ctx.restore();
  }

  private onRoundStart(round: DuelRound): void {
    const { items, theme } = this.options;
    this.scene = sceneFor(round.item, theme.chapters?.[round.item.chapter], theme.particleEffect);
    const open = openWords(round, this.target);
    const goal = open.reduce((sum, choice) => sum + Math.abs(choice.entry.points), 0);
    if (this.hud.track) this.hud.track = startLeg(this.hud.track, round.index, open.length, goal);
    this.hud.currentItemIndex = round.index;
    const intro = items[round.index].introText;
    if (intro) {
      this.hud.contextText = intro;
      this.hud.contextVisible = true;
      this.later('intro', 3000, () => { this.hud.contextVisible = false; });
    }
    this.emit();
  }

  private onDecision({ round, choice, event, points }: DuelDecision): void {
    const { entry } = choice;
    const raw = entry.entry.word ?? '';
    const word = focusedWord(raw, entry.visual?.appearance)?.text ?? raw;
    const base = round.item.base.word ?? '';
    const redirect = 'redirect' in entry ? entry.redirect : undefined;
    const action: FlightAction = {
      round: round.index, base: focusedWord(base, round.item.base.visual?.appearance)?.text ?? base,
      word, redirect, context: entry.context, event, points, level: entry.level ?? round.item.level,
      film: round.item.meta.tags?.includes('filmquote') ? entry.source : undefined, feedbackDurationMs: 0, speedBonus: 0,
      tapped: event === 'distractor_hit_ship',
    };
    this.actions.push(action);
    if (this.hud.track) this.hud.track = advance(this.hud.track, action);
    this.record(round, choice, event, word, points);
    this.notify(action);
  }

  private onRoundSettled(round: DuelRound): void {
    const { engine, ship } = this;
    if (!engine || !ship) return;
    const perfect = round.result === 'ok';
    if (this.hud.track) this.hud.track = advance(this.hud.track);
    for (const record of recordsForRound(perfect, round.score)) {
      if (record.kind === 'attempt') this.options.learningManager.recordAttempt(round.item.id, record.success);
      else this.options.learningManager.recordItemScore(round.item.id, record.score);
    }
    if (!this.options.training) void localProgressProvider.updateChapterProgress(this.options.theme.id, this.options.chapterId, {
      levelsPlayed: round.index + 1, levelsTotal: this.options.items.length, score: engine.score,
    });
    this.motion.nextRound(perfect);
    void this.events.flush();

    if (engine.score !== this.hud.score) {
      this.hud.scoreAnimation = engine.score > this.hud.score ? 'gain' : 'loss';
      this.later('score', 300, () => { this.hud.scoreAnimation = 'none'; });
    }
    if (engine.health < this.hud.health) {
      ship.takeDamage(this.hud.health - engine.health);
      this.hud.healthBlink = true;
      this.later('health', 500, () => { this.hud.healthBlink = false; });
    }
    ship.setShield(engine.shielded);
    this.syncHud();
  }

  private onEnd(alive: boolean): void {
    this.hud.finalScore = this.engine?.score ?? 0;
    this.hud.review = this.actions;
    this.hud.contextEvent = null;
    if (alive) this.hud.chapterComplete = true;
    else this.hud.gameOver = true;
    this.syncHud();
    this.loop?.stop();
    void this.events.flush();
  }

  private notify(action: FlightAction): void {
    const { gameplay } = this.hud;
    if (!gameplay?.showFeedback || !this.metrics) return;
    const { event } = action;
    const missed = event === 'distractor_reached_base' || event === 'correct_reached_base';
    const wanted = event === 'correct_shot' ? gameplay.showCorrectShot
      : event === 'distractor_shot' ? gameplay.showDistractorShot
      : event === 'correct_collected' ? gameplay.showCorrectCollect : gameplay.showDistractorCollision;
    // Of several missed words the first one explains enough.
    if (!wanted || (missed && this.hud.contextEvent?.action?.round === action.round)) return;
    const notice = makeNotice({
      type: event === 'distractor_hit_ship' ? 'distractor_collision' : event as ContextEventData['type'],
      word: action.word, context: action.context ?? '', pointsChange: action.points, position: { ...this.metrics.ship },
    }, action);
    this.hud.contextEvent = notice;
    this.noticeMs = notice.durationMs;
    if (gameplay.feedbackMode === 'pause') this.hud.pausedByContext = true;
  }

  private record(round: DuelRound, choice: DuelDecision['choice'], event: DuelDecision['event'], word: string, points: number): void {
    const { engine, options } = this;
    if (!engine) return;
    const { item } = round;
    const timestamp = new Date().toISOString();
    // One of two is easily guessed. A hit counts as played, never as secure. The statistics only
    // read mistakes from "shooter", and a mistake here is as real as one there.
    const mode = event === 'correct_shot' || event === 'distractor_hit_ship' ? 'shooter' : 'duell';
    const seconds = Math.round(round.age * 1000) / 1000;
    const gameplay = this.hud.gameplay;
    this.events.push({
      session_id: duelSessionId(), user_id: options.userId ?? null, timestamp,
      time_since_spawn: seconds * 1000, reaction_time: seconds, event_type: event, game_mode: mode,
      item_id: item.id, round_uuid: item.roundUuid ?? null, item_uuid: choice.entry.uuid ?? null,
      item_level: choice.entry.level ?? item.level ?? null, word, object_type: choice.role,
      chapter_id: options.chapterId, theme_id: options.theme.id, universe_id: options.universe.id,
      object_speed_multiplier: gameplay ? mapObjectSpeed(gameplay.objectSpeed) : null,
      max_correct: round.choices.filter(c => c.role === 'correct').length,
      max_distractors: round.choices.filter(c => c.role === 'distractor').length,
      is_zen_mode: gameplay?.preset === 'zen', ship_health: engine.health, ship_max_health: this.hud.maxHealth,
      score_change: points, session_score: engine.score, round_score: round.score, streak: engine.streak,
      context: choice.entry.context || null, points: Math.abs(choice.entry.points),
    });
    if (item.roundUuid) this.history.record({
      round_uuid: item.roundUuid, item_uuid: choice.entry.uuid ?? null, object_type: choice.role,
      word, event_type: event, game_mode: mode, timestamp,
    });
  }

  private rememberRounds(): void {
    const { track } = this.hud;
    const { universe, userId, items, theme, wholePlanet } = this.options;
    if (!track) return;
    const rounds = track.legs.flatMap((leg, index) => {
      const item = items[leg.index];
      if (!leg.marks.length || item.theme !== theme.id) return [];
      return [{ chapter: item.chapter, id: item.id, title: item.base.word || item.id,
        correct: leg.marks.filter(mark => mark === 'ok').length, played: leg.marks.length,
        fraction: (index + .5) / track.count }];
    });
    if (rounds.length) rememberFlight({ player: userId, universe: universe.id, theme: theme.id,
      rounds, wholePlanet, origin: this.returnOrigin });
  }

  private syncHud(): void {
    const { engine } = this;
    if (engine) {
      this.hud.score = engine.score;
      this.hud.health = engine.health;
      this.hud.streak = engine.streak;
      this.hud.shielded = engine.shielded;
    }
    this.emit();
  }

  private persist(gameplay: GameplaySettings): void {
    void localProgressProvider.getUISettings()
      .then(settings => localProgressProvider.saveUISettings({ ...settings, gameplaySettings: gameplay }))
      .catch(error => console.warn('Spieleinstellungen konnten nicht gespeichert werden.', error));
  }

  private later(name: 'score' | 'health' | 'intro', ms: number, action: () => void): void {
    clearTimeout(this.timers.get(name));
    this.timers.set(name, setTimeout(() => {
      action();
      this.emit();
    }, ms));
  }

  private emit(): void {
    this.listener?.({ ...this.hud });
  }
}

function shipSkinPath(skin?: string): string | undefined {
  if (!skin || skin.startsWith('/') || skin.startsWith('http')) return skin;
  return `/assets/ships/${skin.endsWith('_ship') ? skin : skin + '_ship'}.svg`;
}
