import { describe, expect, it } from 'vitest';
import { feedbackColor } from '@/core/feedbackPaint';

describe('feedback colors', () => {
  it('keeps lernmodus green for a correct word and red for a distractor', () => {
    expect(feedbackColor({ result: 'correct', surface: 'label', mode: 'lernmodus' })).toBe('#00ff88');
    expect(feedbackColor({ result: 'incorrect', surface: 'body', mode: 'lernmodus' })).toBe('#ff3333');
  });

  it('uses the content color in shooter mode', () => {
    expect(feedbackColor({
      result: 'correct',
      surface: 'body',
      mode: 'shooter',
      contentColor: '#123456',
    })).toBe('#123456');
    expect(feedbackColor({
      result: 'incorrect',
      surface: 'burst',
      mode: 'shooter',
    })).toBe('#ff6600');
    expect(feedbackColor({
      result: 'correct',
      surface: 'label',
      mode: 'shooter',
    })).toBe('#ffffff');
  });
});
