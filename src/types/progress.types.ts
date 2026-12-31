// Progress & Learning State Types (per instructions.txt section 11)

import type { GameMode } from './game.types';

export interface ProgressData {
  themes: Record<string, ThemeProgress>;
  meta: ProgressMeta;
}

export interface ThemeProgress {
  chapters: Record<string, ChapterProgress>;
  themeProgress: number;
  totalScore: number;
}

export interface ChapterProgress {
  levelsPlayed: number;
  levelsTotal: number;
  score: number;
  perfectRuns: number;
  failedRuns: number;
  unlocked: boolean;
  mixMode: boolean;
  lastPlayed: string;
  collectedCorrectIds: string[];
  failedIds: string[];
}

export interface ProgressMeta {
  lastTheme: string;
  lastChapter: string;
  mixModeGlobal: boolean;
  created: string;
  updated: string;
  version: string;
}

export interface LearningState {
  [itemId: string]: ItemLearningState;
}

export interface ItemLearningState {
  attempts: number;
  correctCollects: number;
  correctLaserHits: number;
  distractorKills: number;
  distractorCollisions: number;
  trained: boolean;
  colorCoded: boolean;
  bestScore: number;
  totalScore: number;
  difficultyScaling: {
    currentSpeedMultiplier: number;
    replays: number;
    colorContrast: number;
  };
}

export interface UISettings {
  orientation: 'vertical' | 'horizontal' | 'auto';
  colorScheme: 'dark' | 'light';
  stützräderGlobal: boolean;
  mixModeGlobal: boolean;
  itemOrder?: 'default' | 'random' | 'worst-first-unplayed' | 'newest-first';
  gameMode?: GameMode; // Default: 'shooter'
  mission?: 'standard' | 'reverse' | 'listen'; // Chosen anew for every flight
  gameplaySettings?: GameplaySettings;
}

export type GameplayPreset = 'zen' | 'easy' | 'medium' | 'hard' | 'custom';

export interface GameplaySettings {
  // Active preset or 'custom' if manually adjusted
  preset: GameplayPreset;
  
  // 5 Sliders (0-100 range for UI, mapped to actual values in game logic)
  objectSpeed: number;        // 0-100 → maps to speedMultiplier (0-2.0)
  spawnRate: number;          // 0-100 → maps to objects/second (0-5)
  maxCorrect: number;         // 1-10
  maxDistractors: number;     // 1-10
  animationIntensity: number; // Preset or legacy slider, 0-10
  flightIntensity?: Partial<Record<GameMode, number>>;
  
  /** Show the right and wrong words of a shooter round before they fly. */
  blinkHint?: boolean;

  /** Words per round in quiz mode. Two when missing. */
  duelWords?: 2 | 4;
  /** What to tap in quiz mode. The right words when missing. */
  duelTarget?: 'right' | 'wrong';

  // Context message settings (Master + Sub-toggles)
  feedbackMode?: 'flow' | 'slow' | 'pause';
  showFeedback: boolean;                     // Master toggle
  showCorrectShot: boolean;                  // ❌ Richtige Wörter abgeschossen (Fehler)
  showDistractorCollision: boolean;          // 💥 Falsche Wörter eingesammelt (Fehler)
  showCorrectCollect: boolean;               // ✅ Richtige Wörter eingesammelt (Erfolg)
  showDistractorShot: boolean;               // 💚 Falsche Wörter abgeschossen (Erfolg)
  pauseOnContextMessages: boolean;           // Kurz aufblinken vs. Pause
}

