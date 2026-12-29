export function estimateRoundHeight(
  correctCount: number,
  distractorCount: number,
  mode: 'compact' | 'expanded',
  hasSpacer = true,
): number {
  const spacer = hasSpacer ? 12 : 0;
  if (mode === 'compact') {
    const wrappedRows = Math.max(0, Math.ceil((correctCount + distractorCount) / 3) - 1);
    return spacer + 210 + wrappedRows * 44;
  }
  // Base row + Add Correct row + Add Distractor row = 3 fixed rows, plus entries
  const rows = 3 + correctCount + distractorCount;
  return spacer + rows * 46;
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

/** Largest index whose start is still at or above `offset`. Returns -1 if `starts` is empty. */
export function findRowAt(starts: readonly number[], offset: number): number {
  if (starts.length === 0) return -1;
  let lo = 0;
  let hi = starts.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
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
  const clampedScroll = Math.max(0, Math.min(scrollTop, Math.max(0, total - viewport)));
  const start = Math.max(0, findRowAt(starts, Math.max(0, clampedScroll - overscanPx)));
  const end = Math.min(starts.length, Math.max(0, findRowAt(starts, clampedScroll + viewport + overscanPx)) + 1);
  const topPad = starts[start] ?? 0;
  const bottomPad = Math.max(0, total - (starts[end] ?? total));
  return { start, end, topPad, bottomPad };
}
