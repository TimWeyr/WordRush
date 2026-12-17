// Row types for the five content tables. The column lists live in content.database.ts.

import type { Database } from '@/types/content.database';

export type UniverseRow = Database['public']['Tables']['universes']['Row'];
export type ThemeRow = Database['public']['Tables']['themes']['Row'];
export type ChapterRow = Database['public']['Tables']['chapters']['Row'];
export type RoundRow = Database['public']['Tables']['rounds']['Row'];
export type ItemRow = Database['public']['Tables']['items']['Row'];

export interface ChapterLevelStats {
  maxLevel: number;
  levelCount: number;
  levels: number[];
}
