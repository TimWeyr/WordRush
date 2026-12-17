import type { PlayMode, RuleResult } from '@/logic/learningRules';

/** Unresolved words have a shared outline in shooter, regardless of their result. */
export const wordColors = {
  neutral: '#96caff',
  solution: '#65f3bd',
  decoy: '#ff8b89',
  redirect: '#ffcf80',
} as const;

export type FeedbackSurface = 'label' | 'body' | 'burst' | 'floating';

/** A semantic result plus where it is drawn. The hex lives only in feedbackColor. */
export interface FeedbackPaint {
  result: RuleResult;
  surface: FeedbackSurface;
  mode: PlayMode;
  contentColor?: string;
}

/** Colors the renderer uses for a semantic result. Lernmodus keeps green and red. */
export function feedbackColor(paint: FeedbackPaint): string {
  const content = paint.contentColor;
  if (paint.surface === 'label') {
    if (paint.result === 'correct' && paint.mode === 'lernmodus') return '#00ff88';
    return '#ffffff';
  }
  if (paint.surface === 'body') {
    if (paint.result === 'incorrect') {
      return paint.mode === 'lernmodus' ? '#ff3333' : (content || '#ff6666');
    }
    return paint.mode === 'lernmodus' ? '#00ff88' : (content || '#7fe8a2');
  }
  if (paint.surface === 'burst') {
    if (paint.result === 'incorrect') {
      return paint.mode === 'lernmodus' ? '#ff4400' : '#ff6600';
    }
    return paint.mode === 'lernmodus' ? '#00ff88' : (content || '#F39C12');
  }
  if (paint.result === 'incorrect') return '#ff4444';
  if (paint.result === 'bonus') return '#44ff44';
  return '#00ff88';
}
