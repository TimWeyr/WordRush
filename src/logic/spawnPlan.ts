import { chooseAnswers, hasSequence, wordKnowledge, type AnswerEvent } from '@/logic/answerSelection';
import type { PlayMode } from '@/logic/learningRules';
import type { CorrectEntry, DistractorEntry } from '@/types/content.types';

export interface SpawnPlanInput {
  correct: readonly CorrectEntry[];
  distractors: readonly DistractorEntry[];
  maxCorrect: number;
  maxDistractors: number;
  objectsPerSecond: number;
  isZenMode: boolean;
  random?: () => number;
  history?: readonly AnswerEvent[];
  /** Prefer answers with open mistakes over new ones. */
  training?: boolean;
  universeId?: string;
  mode?: PlayMode;
  roundIndex?: number;
  /** Deal new start positions, so that neither the hint nor the content gives an answer away. */
  shuffleLanes?: boolean;
}

/**
 * Removable playtest. Odd psychiatrie shooter rounds use paired gaps.
 * Delete this block and the `doubleWave` branch in `planSpawns` to restore even spacing.
 */
const DOUBLE_WAVE = {
  universeId: 'psychiatrie',
  mode: 'shooter' as const,
  minObjects: 4,
  tightGap: 0.7,
  wideGap: 1.3,
};

export interface PlannedSpawn {
  type: 'correct' | 'distractor';
  entry: CorrectEntry | DistractorEntry;
  spawnTime: number;
  /** Wears the double rim. */
  tough: boolean;
  /** The player had this word wrong last time. */
  comeback: boolean;
}

const ZEN_START = 1;
const ZEN_SPACING = 0.3;

type PlannedItem =
  | { type: 'correct'; entry: CorrectEntry }
  | { type: 'distractor'; entry: DistractorEntry };

/** Order and spawn times for one round. Does not modify the input arrays or entries. */
export function planSpawns(input: SpawnPlanInput): PlannedSpawn[] {
  const random = input.random ?? Math.random;
  const history = input.history ?? [];
  const ordered = hasSequence(input.correct);
  // Preserve authored sequences and their 1..n scoring rule. Distractors are independent.
  const correct = (ordered || input.correct.length <= input.maxCorrect
    ? input.correct.slice(0, input.maxCorrect)
    : chooseAnswers(fisherYates(input.correct, random), 'correct', input.maxCorrect, history, input.training)
  ).map(copyCorrect);
  const distractors = (input.distractors.length <= input.maxDistractors
    ? input.distractors
    : chooseAnswers(fisherYates(input.distractors, random), 'distractor', input.maxDistractors, history, input.training)
  ).map(copyDistractor);
  const known = wordKnowledge(correct, 'correct', history);
  const knownDistractors = wordKnowledge(distractors, 'distractor', history);
  const comebacks = new Set<CorrectEntry | DistractorEntry>([...known.open, ...knownDistractors.open]);
  // A duel is settled by a single shot and draws no rim.
  const tough = input.mode === 'duell' ? new Set() : toughPair(correct, distractors, knownDistractors.mastered, random);
  const mixed: PlannedItem[] = [
    ...correct.map((entry): PlannedItem => ({ type: 'correct', entry })),
    ...distractors.map((entry): PlannedItem => ({ type: 'distractor', entry })),
  ];
  const sequence = ordered ? interleave(correct, distractors, random) : fisherYates(mixed, random);

  // Spanish imports used distinct flight profiles for translations and decoys.
  // Assign lanes after mixing, independently of the answer and its authored position.
  const spanish = input.universeId === 'spanisch';
  if ((spanish || input.shuffleLanes) && sequence.length) {
    const width = 0.64 / sequence.length;
    const lanes = fisherYates(sequence.map((_, i) => 0.18 + (i + 0.5) * width), random);
    sequence.forEach(({ entry }, index) => {
      entry.spawnPosition = lanes[index];
      entry.spawnSpread = width * 0.5;
      if (spanish) {
        entry.speed = 1;
        entry.behavior = 'linear_inward';
      }
      delete entry.spawnDelay;
    });
  }

  const zenClock = input.isZenMode || input.objectsPerSecond === 0;
  const start = zenClock && !input.roundIndex ? ZEN_START : 0;
  const spacing = zenClock ? ZEN_SPACING : 1 / input.objectsPerSecond;
  const wave = !zenClock && doubleWaveActive(input, sequence);
  const waveTimes = wave ? doubleWaveTimes(sequence.length, spacing) : [];

  return sequence
    .map((item, index) => ({
      type: item.type,
      entry: item.entry,
      tough: tough.has(item.entry),
      comeback: comebacks.has(item.entry),
      spawnTime: wave
        ? waveTimes[index]
        : !zenClock && item.entry.spawnDelay !== undefined
          ? item.entry.spawnDelay
          : start + index * spacing,
    }))
    .sort((a, b) => a.spawnTime - b.spawnTime);
}

/**
 * One distractor with several hit points and one solution share the double rim, so it never tells them apart.
 * Every other word of the round takes a single shot. Both words of the pair count double.
 */
function toughPair(
  correct: readonly CorrectEntry[],
  distractors: readonly DistractorEntry[],
  mastered: ReadonlySet<DistractorEntry>,
  random: () => number,
): Set<CorrectEntry | DistractorEntry> {
  const candidates = distractors.filter(entry => (entry.hp ?? 1) > 1 && !mastered.has(entry));
  const chosen = candidates.length ? candidates[Math.floor(random() * candidates.length)] : undefined;
  for (const entry of distractors) if (entry !== chosen) entry.hp = 1;
  if (!chosen) return new Set();
  if (!correct.length) return new Set([chosen]);
  const top = Math.max(...correct.map(entry => entry.level ?? 1));
  const partners = correct.filter(entry => (entry.level ?? 1) === top);
  const partner = partners[Math.floor(random() * partners.length)];
  const pair = new Set<CorrectEntry | DistractorEntry>([chosen, partner]);
  for (const entry of pair) entry.points *= 2;
  return pair;
}

function doubleWaveActive(input: SpawnPlanInput, sequence: readonly PlannedItem[]): boolean {
  if (input.universeId !== DOUBLE_WAVE.universeId || input.mode !== DOUBLE_WAVE.mode) return false;
  if ((input.roundIndex ?? 0) % 2 === 0) return false;
  if (input.objectsPerSecond <= 0 || sequence.length < DOUBLE_WAVE.minObjects) return false;
  if (sequence.some(item => item.entry.spawnDelay !== undefined)) return false;
  const solutions = sequence.filter((item): item is Extract<PlannedItem, { type: 'correct' }> => item.type === 'correct');
  // The editor assigns 1 even to a lone answer. There is no sequence to protect.
  if (solutions.length === 1 && solutions[0].entry.collectionOrder === 1) return true;
  return !hasSequence(solutions.map(item => item.entry));
}

/** Gaps alternate 0.7d and 1.3d. An even count keeps the final gap at d, so the wave ends with the even stream. */
function doubleWaveTimes(count: number, spacing: number): number[] {
  const times = [0];
  for (let gap = 0; gap < count - 1; gap += 1) {
    const lastGap = gap === count - 2;
    const evenCount = count % 2 === 0;
    const factor = lastGap && evenCount
      ? 1
      : gap % 2 === 0 ? DOUBLE_WAVE.tightGap : DOUBLE_WAVE.wideGap;
    times.push(times[times.length - 1] + factor * spacing);
  }
  return times;
}

function copyCorrect(entry: CorrectEntry): CorrectEntry {
  return {
    ...entry,
    entry: { ...entry.entry },
    visual: { ...entry.visual },
  };
}

function copyDistractor(entry: DistractorEntry): DistractorEntry {
  return {
    ...entry,
    entry: { ...entry.entry },
    visual: { ...entry.visual },
  };
}

/** Ordered solutions stay in slice order. Distractors are shuffled and woven between them. */
function interleave(
  correct: readonly CorrectEntry[],
  distractors: readonly DistractorEntry[],
  random: () => number,
): PlannedItem[] {
  const mixed = fisherYates(distractors.map(entry => ({ type: 'distractor' as const, entry })), random);
  const markers = fisherYates([
    ...correct.map(() => 'c' as const),
    ...mixed.map(() => 'd' as const),
  ], random);
  const result: PlannedItem[] = [];
  let correctIndex = 0;
  let distractorIndex = 0;
  for (const marker of markers) {
    if (marker === 'c') {
      result.push({ type: 'correct', entry: correct[correctIndex] });
      correctIndex += 1;
    } else {
      result.push(mixed[distractorIndex]);
      distractorIndex += 1;
    }
  }
  return result;
}

function fisherYates<T>(items: readonly T[], random: () => number): T[] {
  const copy = items.slice();
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(random() * (index + 1));
    const current = copy[index];
    copy[index] = copy[swapIndex];
    copy[swapIndex] = current;
  }
  return copy;
}
