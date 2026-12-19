import { useEffect, useLayoutEffect, useRef } from 'react';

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

/**
 * Tiny runway next to the spawn sliders.
 * The dots fly only while a slider is held, then freeze.
 */
export function SpawnStage({ spawnPosition, spawnSpread, speed, behavior, live }: SpawnStageProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const liveRef = useRef(live);
  const configRef = useRef({ spawnPosition, spawnSpread, speed, behavior });
  const dotsRef = useRef<Dot[]>([0, 1, 2].map(seed => ({ x: 0, y: 10, seed })));
  const frameRef = useRef(0);

  useLayoutEffect(() => {
    liveRef.current = live;
    configRef.current = { spawnPosition, spawnSpread, speed, behavior };
    if (live) return;
    dotsRef.current.forEach((dot, index) => {
      dot.x = spawnPosition * WIDTH + (index - 1) * spawnSpread * WIDTH;
    });
  }, [spawnPosition, spawnSpread, speed, behavior, live]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext('2d');
    if (!canvas || !context) return;
    let raf = 0;

    const place = () => {
      const { spawnPosition: position, spawnSpread: spread } = configRef.current;
      dotsRef.current.forEach((dot, index) => {
        dot.x = position * WIDTH + (index - 1) * spread * WIDTH;
        dot.y = 10;
      });
    };

    const paint = (advance: boolean) => {
      const { speed: velocity, behavior: motion } = configRef.current;
      const frame = frameRef.current;
      context.clearRect(0, 0, WIDTH, HEIGHT);
      context.fillStyle = 'rgba(8, 12, 24, 0.92)';
      context.fillRect(0, 0, WIDTH, HEIGHT);
      context.strokeStyle = 'rgba(255,255,255,0.16)';
      context.strokeRect(0.5, 0.5, WIDTH - 1, HEIGHT - 1);
      context.beginPath();
      context.arc(WIDTH / 2, HEIGHT - 10, 7, 0, Math.PI * 2);
      context.fillStyle = 'rgba(255,255,255,0.35)';
      context.fill();

      for (const dot of dotsRef.current) {
        context.beginPath();
        context.arc(dot.x, dot.y, 4, 0, Math.PI * 2);
        context.fillStyle = dot.seed === 1 ? '#00ff88' : '#7eb6ff';
        context.fill();
        if (!advance) continue;
        dot.y += 0.45 + velocity * 0.35;
        if (motion === 'zigzag') dot.x += Math.sin(frame * 0.2 + dot.seed) * 1.4;
        else if (motion === 'wave') dot.x += Math.sin(dot.y * 0.08) * 0.8;
        else if (motion === 'spiral') dot.x += Math.cos(frame * 0.15 + dot.seed) * 1.2;
        else if (motion === 'bounce') dot.x += Math.sin(frame * 0.08 * velocity + dot.seed) * 0.9;
        else if (motion === 'seek_center') dot.x += (WIDTH / 2 - dot.x) * 0.04;
        if (dot.y > HEIGHT - 16) place();
      }
      if (advance) frameRef.current += 1;
    };

    place();
    const loop = () => {
      paint(liveRef.current);
      raf = requestAnimationFrame(loop);
    };
    loop();
    return () => cancelAnimationFrame(raf);
  }, []);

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
