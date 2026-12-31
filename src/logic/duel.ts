import { planSpawns } from './spawnPlan';
import { scoreCorrectShot, scoreDistractorShot, streakAfterCorrect, streakAfterMistake } from './learningRules';
import type { AnswerEvent, AnswerEventType } from './answerSelection';
import type { CorrectEntry, DistractorEntry, Item } from '@/types/content.types';

/** Words around the base: one of each kind, or up to four. */
export type DuelWords = 2 | 4;
/** What the player taps: right words are pulled into the base, wrong ones are shot. */
export type DuelTarget = 'right' | 'wrong';

export interface DuelChoice {
  role: 'correct' | 'distractor';
  entry: CorrectEntry | DistractorEntry;
  /** Tapped, and how many seconds ago. */
  shot?: boolean;
  since?: number;
}

export interface DuelRound {
  index: number;
  item: Item;
  choices: DuelChoice[];
  /** Top edge in pixels. A mistake freezes it, a solved round drops away. */
  y: number;
  /** Seconds since the round became the one to answer. */
  age: number;
  result?: 'ok' | 'error' | 'miss';
  settledFor: number;
  score: number;
}

export interface DuelField {
  top: number;
  /** A round jumps down to this line and only falls slowly from here. */
  read: number;
  miss: number;
  spacing: number;
}

export interface DuelDecision {
  round: DuelRound;
  choice: DuelChoice;
  event: Extract<AnswerEventType, 'distractor_shot' | 'correct_shot' | 'distractor_reached_base'
    | 'correct_collected' | 'distractor_hit_ship' | 'correct_reached_base'>;
  points: number;
}

const hasWord = (entry: { entry: { word?: string } }) => !!entry.entry.word?.trim();

/** A duel needs a base word with at least one right and one wrong word. */
export function canDuel(item: Item): boolean {
  return !!item.base.word?.trim() && item.correct.some(hasWord) && item.distractors.some(hasWord);
}

/** Two of each kind when possible. The other kind fills the gap of a round with a single solution. */
export function duelMix(correct: number, distractors: number, words: DuelWords): { correct: number; distractors: number } {
  if (words === 2) return { correct: 1, distractors: 1 };
  const wrong = Math.min(distractors, Math.max(2, 4 - correct));
  return { correct: Math.min(correct, 4 - wrong), distractors: wrong };
}

export function planDuel(item: Item, words: DuelWords, options: {
  history?: readonly AnswerEvent[]; training?: boolean; random?: () => number;
} = {}): DuelChoice[] {
  const random = options.random ?? Math.random;
  const correct = item.correct.filter(hasWord);
  const distractors = item.distractors.filter(hasWord);
  const mix = duelMix(correct.length, distractors.length, words);
  const choices = planSpawns({
    // Only a few words appear, so an authored order must not pin the round to the first solution.
    correct: correct.map(entry => ({ ...entry, collectionOrder: undefined })),
    distractors, maxCorrect: mix.correct, maxDistractors: mix.distractors,
    objectsPerSecond: 1, mode: 'duell', isZenMode: false, history: options.history, training: options.training, random,
  }).map(({ type, entry }): DuelChoice => ({ role: type, entry }));
  // planSpawns honours authored delays. Places must not follow them.
  for (let i = choices.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [choices[i], choices[j]] = [choices[j], choices[i]];
  }
  return choices;
}

const CATCH_UP = 900;
const DECISION_SECONDS = 5;
export const HOLD = { ok: 0.35, error: 1.2, miss: 1.2 };
/** Seconds the beam needs to bring a right word to the base. */
export const PULL = 0.36;

/** A tap on the wrong kind is a mistake. The last one of the wanted kind solves the round. */
const EVENTS = {
  right: { hit: 'correct_collected', mistake: 'distractor_hit_ship', miss: 'correct_reached_base' },
  wrong: { hit: 'distractor_shot', mistake: 'correct_shot', miss: 'distractor_reached_base' },
} as const;
export const wantedRole = (target: DuelTarget): DuelChoice['role'] => target === 'right' ? 'correct' : 'distractor';
/** How long a solved round waits for its last word before it drops away. */
export const pullTime = (target: DuelTarget): number => target === 'right' ? PULL : 0;

export interface DuelOptions {
  items: readonly Item[];
  startIndex: number;
  words: DuelWords;
  target: DuelTarget;
  /** 1 is medium. 0 keeps the words still. */
  speed: number;
  health: number;
  field: DuelField;
  plan: (item: Item) => DuelChoice[];
  onStart?: (round: DuelRound) => void;
  onDecision?: (decision: DuelDecision) => void;
  onSettled?: (round: DuelRound) => void;
  onEnd?: (alive: boolean) => void;
}

/** Rules of the quiz. Knows no canvas, no storage and no clock. */
export class DuelEngine {
  health: number;
  score = 0;
  streak = 0;
  shielded = false;
  /** Settled rounds that still fade, then the round to answer and those behind it. */
  rounds: DuelRound[] = [];
  private ended = false;

  constructor(private readonly options: DuelOptions) {
    this.health = options.health;
  }

  begin(): void {
    const { field, startIndex } = this.options;
    this.fill(startIndex, field.top);
    const first = this.current;
    if (first) this.options.onStart?.(first);
  }

  get current(): DuelRound | undefined {
    return this.rounds.find(round => !round.result);
  }

  /** A mistake stays on screen for a moment. Nothing else can be tapped meanwhile. */
  get holding(): boolean {
    return this.rounds.some(round => round.result && round.result !== 'ok' && round.settledFor < HOLD[round.result]);
  }

  resize(field: DuelField): void {
    const before = this.options.field;
    const share = (field.miss - field.top) / Math.max(1, before.miss - before.top);
    const current = this.current;
    for (const round of this.rounds) round.y = field.top + (round.y - before.top) * share;
    this.options.field = field;
    if (current) this.arrange(current.y);
  }

  update(dt: number): void {
    if (this.ended) return;
    const held = this.holding;
    const pull = pullTime(this.options.target);
    for (const round of this.rounds) {
      for (const choice of round.choices) if (choice.shot) choice.since = (choice.since ?? 0) + dt;
      if (!round.result) continue;
      round.settledFor += dt;
      // A solved round drops away at the pace at which the next one arrives, so they never overlap.
      if (round.result === 'ok' && round.settledFor > pull) round.y += CATCH_UP * dt;
    }
    this.rounds = this.rounds.filter(round => !round.result || round.settledFor < HOLD[round.result] + (round.result === 'ok' ? pull : 0));
    if (held) return;
    const current = this.current;
    if (!current || this.health <= 0) {
      if (this.rounds.some(round => round.result)) return;
      this.ended = true;
      this.options.onEnd?.(this.health > 0);
      return;
    }
    // The next round follows once the word has arrived. It can be answered before that.
    if (this.rounds.some(round => round.result === 'ok' && round.settledFor <= pull)) return;
    const { field, words, speed } = this.options;
    current.age += dt;
    if (current.y < field.read) {
      this.arrange(Math.min(field.read, current.y + CATCH_UP * dt));
      return;
    }
    const seconds = DECISION_SECONDS * (words === 4 ? 1.6 : 1);
    this.arrange(current.y + (field.miss - field.read) / seconds * speed * dt);
    if (current.y >= field.miss) this.pass(current);
  }

  shoot(index: number): DuelChoice | undefined {
    const round = this.current;
    const choice = round?.choices[index];
    if (!round || !choice || choice.shot || this.ended || this.holding || this.health <= 0) return undefined;
    const { target } = this.options;
    choice.shot = true;
    choice.since = 0;
    if (choice.role !== wantedRole(target)) {
      this.streak = streakAfterMistake(this.streak).streak;
      this.decide(round, choice, EVENTS[target].mistake, scoreCorrectShot(Math.abs(choice.entry.points)).points);
      this.hurt();
      this.settle(round, 'error');
      return choice;
    }
    const step = streakAfterCorrect(this.streak, this.shielded);
    this.streak = step.streak;
    this.shielded ||= step.activateShield;
    this.decide(round, choice, EVENTS[target].hit,
      scoreDistractorShot({ mode: 'duell', colorCoded: false, basePoints: Math.abs(choice.entry.points) }).points);
    if (!openWords(round, target).length) this.settle(round, 'ok');
    return choice;
  }

  private pass(round: DuelRound): void {
    this.streak = 0;
    const { target } = this.options;
    for (const choice of openWords(round, target)) this.decide(round, choice, EVENTS[target].miss, 0);
    this.hurt();
    this.settle(round, 'miss');
  }

  private hurt(): void {
    if (this.shielded) this.shielded = false;
    else this.health = Math.max(0, this.health - 1);
  }

  private decide(round: DuelRound, choice: DuelChoice, event: DuelDecision['event'], points: number): void {
    round.score += points;
    this.score += points;
    this.options.onDecision?.({ round, choice, event, points });
  }

  private settle(round: DuelRound, result: NonNullable<DuelRound['result']>): void {
    round.result = result;
    this.options.onSettled?.(round);
    const next = this.current;
    if (!next || this.health <= 0) return;
    this.fill(next.index + 1, next.y);
    this.options.onStart?.(next);
  }

  /** Keep enough rounds behind the current one to reach the top edge. */
  private fill(from: number, y: number): void {
    const { items, plan } = this.options;
    const last = Math.min(items.length - 1, (this.current?.index ?? from) + 3);
    const known = this.rounds[this.rounds.length - 1]?.index ?? from - 1;
    for (let index = known + 1; index <= last; index++) {
      this.rounds.push({ index, item: items[index], choices: plan(items[index]), y, age: 0, settledFor: 0, score: 0 });
    }
    this.arrange(y);
  }

  private arrange(y: number): void {
    let line = y;
    for (const round of this.rounds) {
      if (round.result) continue;
      round.y = line;
      line -= this.options.field.spacing;
    }
  }
}

/** Words of the wanted kind that are still to be tapped. */
export const openWords = (round: DuelRound, target: DuelTarget): DuelChoice[] =>
  round.choices.filter(choice => choice.role === wantedRole(target) && !choice.shot);
