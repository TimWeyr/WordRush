// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { getCurrentPdfSelection } from '@/utils/pdfSelection';

describe('getCurrentPdfSelection', () => {
  it('reads a stored galaxy selection without loading the PDF library', () => {
    localStorage.setItem('wordrush_lastSelection', JSON.stringify({
      universeId: 'alltag',
      themeId: 'aufstehen',
      chapterId: 'morgen',
      mode: 'shooter',
    }));

    expect(getCurrentPdfSelection()).toEqual({
      universeId: 'alltag',
      themeId: 'aufstehen',
      chapterId: 'morgen',
      mode: 'shooter',
    });
  });

  it('returns null when the stored selection is not JSON', () => {
    localStorage.setItem('wordrush_lastSelection', '{');
    expect(getCurrentPdfSelection()).toBeNull();
  });
});
