// Main Game Loop with requestAnimationFrame

export class GameLoop {
  private running: boolean = false;
  private suspended: boolean = false;
  private lastTime: number = 0;
  private rafId: number | null = null;
  private updateCallback: (deltaTime: number) => void;
  private renderCallback: () => void;

  constructor(
    updateCallback: (deltaTime: number) => void,
    renderCallback: () => void
  ) {
    this.updateCallback = updateCallback;
    this.renderCallback = renderCallback;
  }

  start(): void {
    if (this.running) return;

    this.running = true;
    this.lastTime = performance.now();
    document.addEventListener('visibilitychange', this.onVisibility);
    if (document.hidden) {
      this.suspended = true;
      return;
    }
    this.suspended = false;
    this.loop(this.lastTime);
  }

  stop(): void {
    this.running = false;
    this.suspended = false;
    document.removeEventListener('visibilitychange', this.onVisibility);
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  private onVisibility = (): void => {
    if (!this.running) return;
    if (document.hidden) {
      this.suspended = true;
      if (this.rafId !== null) {
        cancelAnimationFrame(this.rafId);
        this.rafId = null;
      }
      return;
    }
    if (!this.suspended) return;
    this.suspended = false;
    this.lastTime = performance.now();
    this.rafId = requestAnimationFrame(this.loop);
  };

  private loop = (currentTime: number): void => {
    if (!this.running || this.suspended) return;

    // Calculate delta time in seconds
    const deltaTime = Math.min((currentTime - this.lastTime) / 1000, 0.1); // Cap at 100ms
    this.lastTime = currentTime;

    // Update game state
    this.updateCallback(deltaTime);

    // Render frame
    this.renderCallback();

    this.rafId = requestAnimationFrame(this.loop);
  };

  isRunning(): boolean {
    return this.running;
  }
}

