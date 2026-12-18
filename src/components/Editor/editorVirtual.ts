export function estimateRoundHeight(
  correctCount: number,
  distractorCount: number,
  mode: 'compact' | 'expanded',
): number {
  if (mode === 'compact') return 168;
  const rows = 2 + correctCount + distractorCount + 2;
  return 12 + rows * 46;
}

export function prefixHeights(heights: readonly number[]): { starts: number[]; total: number } {
  const starts = new Array<number>(heights.length);
  let total = 0;
  for (let index = 0; index < heights.length; index += 1) {
    starts[index] = total;
    total += heights[index];
  }
  return { starts, total };
}

/** Largest index whose start is still at or above `offset`. */
export function findRowAt(starts: readonly number[], offset: number): number {
  let lo = 0;
  let hi = starts.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (starts[mid] <= offset) lo = mid + 1;
    else hi = mid;
  }
  return Math.max(0, lo - 1);
}

export function visibleRange(
  starts: readonly number[],
  total: number,
  scrollTop: number,
  viewport: number,
  overscanPx: number,
): { start: number; end: number; topPad: number; bottomPad: number } {
  if (starts.length === 0) return { start: 0, end: 0, topPad: 0, bottomPad: 0 };
  const start = findRowAt(starts, Math.max(0, scrollTop - overscanPx));
  const end = Math.min(starts.length, findRowAt(starts, scrollTop + viewport + overscanPx) + 1);
  const topPad = starts[start] ?? 0;
  const bottomPad = Math.max(0, total - (starts[end] ?? total));
  return { start, end, topPad, bottomPad };
}
