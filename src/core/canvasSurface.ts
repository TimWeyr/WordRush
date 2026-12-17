// CSS pixels stay the coordinate system. The bitmap follows the element's box
// so a click lands on the same object after a resize or a turn of the phone.
// A denser device buffer is a later graphics step and is not applied here.

export interface CanvasSize {
  width: number;
  height: number;
  changed: boolean;
}

export function syncCanvasCssSize(canvas: HTMLCanvasElement): CanvasSize {
  const rect = canvas.getBoundingClientRect();
  if (rect.width < 1 || rect.height < 1) {
    return { width: canvas.width, height: canvas.height, changed: false };
  }
  const width = Math.round(rect.width);
  const height = Math.round(rect.height);
  const changed = canvas.width !== width || canvas.height !== height;
  if (changed) {
    canvas.width = width;
    canvas.height = height;
  }
  return { width, height, changed };
}

export function clientToCanvas(
  canvas: HTMLCanvasElement,
  clientX: number,
  clientY: number,
): { x: number; y: number } {
  const rect = canvas.getBoundingClientRect();
  const scaleX = rect.width > 0 ? canvas.width / rect.width : 1;
  const scaleY = rect.height > 0 ? canvas.height / rect.height : 1;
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
  document.addEventListener('visibilitychange', onOrientation);
  return () => {
    observer.disconnect();
    window.removeEventListener('orientationchange', onOrientation);
    document.removeEventListener('visibilitychange', onOrientation);
  };
}
