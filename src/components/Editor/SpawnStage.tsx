import { useEffect, useRef } from 'react';

interface SpawnStageProps {
  spawnPosition: number;
  spawnSpread: number;
  speed: number;
  behavior: string;
  live: boolean;
}

interface Dot {
  x: number;
  y: number;
  seed: number;
}

const WIDTH = 220;
const HEIGHT = 96;

function paintStage(
  context: CanvasRenderingContext2D,
  dots: readonly Dot[],
): void {
  context.clearRect(0, 0, WIDTH, HEIGHT);
  context.fillStyle = 'rgba(8, 12, 24, 0.92)';
  context.fillRect(0, 0, WIDTH, HEIGHT);
  context.strokeStyle = 'rgba(255,255,255,0.16)';
  context.strokeRect(0.5, 0.5, WIDTH - 1, HEIGHT - 1);
  context.beginPath();
  context.arc(WIDTH / 2, HEIGHT - 10, 7, 0, Math.PI * 2);
  context.fillStyle = 'rgba(255,255,255,0.35)';
  context.fill();

  for (const dot of dots) {
    context.beginPath();
    context.arc(dot.x, dot.y, 4, 0, Math.PI * 2);
    context.fillStyle = dot.seed === 1 ? '#00ff88' : '#7eb6ff';
    context.fill();
  }
}

/**
 * Tiny runway next to the spawn sliders.
 * Only schedules requestAnimationFrame while live === true; renders a single static frame when idle.
 */
export function SpawnStage({ spawnPosition, spawnSpread, speed, behavior, live }: SpawnStageProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const configRef = useRef({ spawnPosition, spawnSpread, speed, behavior });
  const dotsRef = useRef<Dot[]>([0, 1, 2].map(seed => ({ x: 0, y: 10, seed })));
  const phaseRef = useRef(0);

  useEffect(() => {
    configRef.current = { spawnPosition, spawnSpread, speed, behavior };
    const canvas = canvasRef.current;
    const context = canvas?.getContext('2d');
    if (!canvas || !context) return;

    const place = () => {
      const { spawnPosition: position, spawnSpread: spread } = configRef.current;
      dotsRef.current.forEach((dot, index) => {
        dot.x = position * WIDTH + (index - 1) * spread * WIDTH;
        dot.y = 10;
      });
    };

    if (!live) {
      place();
      paintStage(context, dotsRef.current);
      return;
    }

    place();
    phaseRef.current = 0;
    let raf = 0;
    let lastTime = performance.now();

    const step = (now: number) => {
      const dt = Math.min(Math.max((now - lastTime) / 16.667, 0.25), 3);
      lastTime = now;

      const { speed: velocity, behavior: motion } = configRef.current;
      phaseRef.current += dt;
      const phase = phaseRef.current;

      let shouldReset = false;
      for (const dot of dotsRef.current) {
        dot.y += (0.45 + velocity * 0.35) * dt;
        if (motion === 'zigzag') dot.x += Math.sin(phase * 0.2 + dot.seed) * 1.4 * dt;
        else if (motion === 'wave') dot.x += Math.sin(dot.y * 0.08) * 0.8 * dt;
        else if (motion === 'spiral') dot.x += Math.cos(phase * 0.15 + dot.seed) * 1.2 * dt;
        else if (motion === 'bounce') dot.x += Math.sin(phase * 0.08 * velocity + dot.seed) * 0.9 * dt;
        else if (motion === 'seek_center') dot.x += (WIDTH / 2 - dot.x) * (1 - Math.pow(0.96, dt));
        if (dot.y > HEIGHT - 16) shouldReset = true;
      }

      if (shouldReset) {
        place();
      }

      paintStage(context, dotsRef.current);
      raf = requestAnimationFrame(step);
    };

    paintStage(context, dotsRef.current);
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [spawnPosition, spawnSpread, speed, behavior, live]);

  return (
    <canvas
      ref={canvasRef}
      width={WIDTH}
      height={HEIGHT}
      className="editor-spawn-stage"
      aria-hidden="true"
    />
  );
}
