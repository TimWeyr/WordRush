// Position is measured in planet spacings. Pixel distances are converted at input.
export class OrbitMotion {
  position = 0;
  private target = 0;
  private idle = 0;
  private reduced = false;
  private phase: 'rest' | 'drag' | 'coast' | 'settle' = 'rest';

  reset(position: number) {
    this.reduced = false;
    this.position = this.target = position;
    this.phase = 'rest';
    this.idle = 0;
  }

  focus(count: number) {
    return count ? ((Math.round(this.position) % count) + count) % count : 0;
  }

  drag(position: number) {
    this.position = position;
    this.phase = 'drag';
    this.reduced = false;
  }

  release(speed: number, reduced: boolean) {
    // At most a fraction of a turn beyond a flick. A held drag has zero speed.
    this.target = this.position + Math.max(-0.85, Math.min(0.85, speed * 0.095));
    this.idle = 0;
    this.phase = 'coast';
    if (reduced) this.reset(Math.round(this.position));
  }

  wheel(delta: number, reduced: boolean) {
    if (this.phase !== 'coast') this.target = this.position;
    this.target += delta;
    this.reduced = reduced;
    this.idle = 0;
    this.phase = 'coast';
    if (reduced) this.position = this.target;
  }

  step(direction: number, reduced: boolean) {
    this.target = Math.round(this.phase === 'settle' ? this.target : this.position) + direction;
    this.phase = 'settle';
    if (reduced) this.reset(this.target);
  }

  update(dt: number, reduced = this.reduced) {
    if (this.phase === 'rest' || this.phase === 'drag') return;
    if (this.phase === 'coast') {
      this.idle += dt;
      this.position += (this.target - this.position) * (1 - Math.exp(-dt / 0.085));
      if (this.idle < 0.16) return;
      this.target = Math.round(this.target);
      this.phase = 'settle';
    }
    if (reduced) return this.reset(this.target);
    this.position += (this.target - this.position) * (1 - Math.exp(-dt / 0.072));
    if (Math.abs(this.target - this.position) < 0.001) this.reset(this.target);
  }
}
