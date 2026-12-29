// CSS pixels stay the coordinate system for layout, camera, input and hits.
// Only the bitmap is denser: the context carries a matching scale, so drawing
// code keeps using CSS pixels. Ask surfaceSize() for the size, never canvas.width.

export interface CanvasSize {
  width: number;
  height: number;
  changed: boolean;
}

interface Surface { width: number; height: number; ratio: number }

const MAX_RATIO = 2;
// Beyond this a large high-density monitor costs more fill rate than it shows.
const MAX_PIXELS = 6_000_000;
const surfaces = new WeakMap<HTMLCanvasElement, Surface>();

export function densityFor(width: number, height: number): number {
  const device = (typeof window !== 'undefined' && window.devicePixelRatio) || 1;
  const budget = Math.sqrt(MAX_PIXELS / Math.max(1, width * height));
  return Math.max(1, Math.min(MAX_RATIO, device, budget));
}

/** Give the bitmap device pixels while the context keeps drawing in CSS pixels. */
export function sizeSurface(canvas: HTMLCanvasElement, width: number, height: number): boolean {
  const ratio = densityFor(width, height);
  const bitmapWidth = Math.round(width * ratio);
  const bitmapHeight = Math.round(height * ratio);
  const before = surfaces.get(canvas);
  if (before?.width === width && before.height === height && before.ratio === ratio
    && canvas.width === bitmapWidth && canvas.height === bitmapHeight) return false;
  // Assigning a size clears the bitmap and resets the context.
  canvas.width = bitmapWidth;
  canvas.height = bitmapHeight;
  surfaces.set(canvas, { width, height, ratio });
  if (ratio !== 1) canvas.getContext('2d')?.setTransform(bitmapWidth / width, 0, 0, bitmapHeight / height, 0, 0);
  return true;
}

/** Size in CSS pixels. A canvas without a surface, such as a cached layer, is 1:1. */
export function surfaceSize(canvas: HTMLCanvasElement): { width: number; height: number } {
  return surfaces.get(canvas) ?? canvas;
}

/** Shadow blur ignores the context scale, so callers multiply it by this. */
export function surfaceRatio(canvas: HTMLCanvasElement): number {
  return surfaces.get(canvas)?.ratio ?? 1;
}

export function syncCanvasCssSize(canvas: HTMLCanvasElement): CanvasSize {
  // The layout size, because the bounding box shrinks during the entry animation.
  const rect = canvas.clientWidth ? { width: canvas.clientWidth, height: canvas.clientHeight }
    : canvas.getBoundingClientRect();
  if (rect.width < 1 || rect.height < 1) {
    const { width, height } = surfaceSize(canvas);
    return { width, height, changed: false };
  }
  const width = Math.round(rect.width);
  const height = Math.round(rect.height);
  return { width, height, changed: sizeSurface(canvas, width, height) };
}

export function clientToCanvas(
  canvas: HTMLCanvasElement,
  clientX: number,
  clientY: number,
): { x: number; y: number } {
  const rect = canvas.getBoundingClientRect();
  const size = surfaceSize(canvas);
  const scaleX = rect.width > 0 ? size.width / rect.width : 1;
  const scaleY = rect.height > 0 ? size.height / rect.height : 1;
  return {
    x: (clientX - rect.left) * scaleX,
    y: (clientY - rect.top) * scaleY,
  };
}

export function watchCanvasCssSize(
  canvas: HTMLCanvasElement,
  onSize: (width: number, height: number) => void,
): () => void {
  const apply = (): void => {
    const size = syncCanvasCssSize(canvas);
    if (size.changed) onSize(size.width, size.height);
  };
  apply();
  const observer = new ResizeObserver(apply);
  observer.observe(canvas);
  const onOrientation = (): void => {
    requestAnimationFrame(apply);
  };
  window.addEventListener('orientationchange', onOrientation);
  // Browser zoom or a move to another monitor can change the density alone.
  window.addEventListener('resize', apply);
  document.addEventListener('visibilitychange', onOrientation);
  return () => {
    observer.disconnect();
    window.removeEventListener('orientationchange', onOrientation);
    window.removeEventListener('resize', apply);
    document.removeEventListener('visibilitychange', onOrientation);
  };
}
