/** The guardian of a planet. It hovers behind the words and never touches the ship. */
export class Boss {
  hp: number;
  private flash = 0;
  private time = 0;
  /** Seconds since the final hit. */
  private gone = 0;

  constructor(readonly max: number, private readonly color: string) {
    this.hp = max;
  }

  get defeated(): boolean {
    return this.hp <= 0;
  }

  hit(): void {
    if (this.defeated) return;
    this.hp--;
    this.flash = 1;
  }

  update(deltaTime: number): void {
    this.time += deltaTime;
    this.flash = Math.max(0, this.flash - deltaTime * 4);
    if (this.defeated) this.gone += deltaTime;
  }

  paint(ctx: CanvasRenderingContext2D, width: number, height: number, calm: boolean): void {
    if (this.gone > 1.1) return;
    const size = Math.min(width * 0.3, height * 0.17, 150);
    const sway = calm ? 0 : Math.sin(this.time * 0.7);
    const x = width / 2 + sway * width * 0.12;
    const y = Math.max(150, height * 0.22) + (calm ? 0 : Math.sin(this.time * 1.3) * 6);
    ctx.save();
    ctx.translate(x, y);
    ctx.globalAlpha = 0.72 * (1 - this.gone / 1.1);
    if (this.defeated) ctx.scale(1 + this.gone * 0.7, 1 + this.gone * 0.7);

    const hull = ctx.createLinearGradient(0, -size * 0.5, 0, size * 0.5);
    hull.addColorStop(0, '#39466f');
    hull.addColorStop(1, '#121831');
    ctx.fillStyle = hull;
    ctx.strokeStyle = this.flash > 0 ? '#ffffff' : this.color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, -size * 0.42);
    for (const [px, py] of [[0.45, -0.3], [1, -0.05], [0.72, 0.12], [0.5, 0.1], [0.3, 0.42], [0.12, 0.25],
      [-0.12, 0.25], [-0.3, 0.42], [-0.5, 0.1], [-0.72, 0.12], [-1, -0.05], [-0.45, -0.3]]) {
      ctx.lineTo(px * size, py * size);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = this.flash > 0 ? '#ffffff' : '#ff6f8a';
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(side * size * 0.28, -size * 0.04, size * 0.13, size * 0.055, side * 0.35, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    if (this.defeated) {
      ctx.save();
      ctx.globalAlpha = 1 - this.gone / 1.1;
      ctx.strokeStyle = '#ffe3a6';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(x, y, size * (0.4 + this.gone * 1.6), 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      return;
    }
    const bar = Math.min(220, width * 0.5);
    ctx.save();
    ctx.fillStyle = '#0a1226d0';
    ctx.fillRect(width / 2 - bar / 2 - 2, y - size * 0.5 - 16, bar + 4, 9);
    ctx.fillStyle = '#ff6f8a';
    ctx.fillRect(width / 2 - bar / 2, y - size * 0.5 - 14, bar * this.hp / this.max, 5);
    ctx.restore();
  }
}
