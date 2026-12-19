import { glow } from '@/effects/DeepSpace';
import type { GalaxyCamera } from '@/logic/GalaxyCamera';
import type { MoonLayout, ItemLayout } from '@/logic/GalaxyLayout';

// Follow the actual layout even if the player pans during the flight.
export function paintReturn(ctx: CanvasRenderingContext2D, camera: GalaxyCamera,
  arrival: {start:number; moon:MoonLayout; target:ItemLayout}): boolean {
  const ms = performance.now() - arrival.start;
  if (ms > 2150) return false;
  const point = camera.worldToScreen(arrival.target);
  const center = camera.worldToScreen(arrival.moon);
  const radius = Math.hypot(point.x-center.x,point.y-center.y);
  const angle = Math.atan2(point.y-center.y,point.x-center.x);
  const t = Math.max(0, Math.min(1,(ms-200)/950));
  ctx.save();
  ctx.lineCap = 'round';
  ctx.shadowBlur = 10;
  ctx.shadowColor = '#86ffeb';
  if (t < 1) {
    for (let i=17; i>=0; i--) {
      const u = Math.max(0, t-i*.007);
      const x = point.x*u + (1-u)*ctx.canvas.width*.16 + Math.sin(u*Math.PI)*84;
      const y = point.y*u + (1-u)*ctx.canvas.height*.84 - Math.sin(u*Math.PI)*108;
      ctx.globalAlpha = (1-i/18)*Math.min(t*6,1);
      if (!i) glow(ctx,x,y,27,'#91fff7');
      ctx.fillStyle = i ? '#92fff2' : '#fff';
      ctx.beginPath();
      ctx.arc(x,y,i ? 2-i*.09 : 4,0,Math.PI*2);
      ctx.fill();
    }
  } else {
    const wave = (ms-1150)/1000;
    ctx.globalAlpha=1-wave;
    glow(ctx,point.x,point.y,38,'#a8fff0');
    ctx.strokeStyle='#bdfff3';
    ctx.lineWidth=2.6;
    for (const dir of [-1,1]) {
      const a = angle+dir*wave*Math.PI;
      ctx.beginPath();
      ctx.arc(center.x,center.y,radius,a-.19,a+.19);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(point.x,point.y,7+wave*26,0,Math.PI*2);
    ctx.stroke();
  }
  ctx.restore();
  return true;
}
