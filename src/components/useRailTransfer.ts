import { useLayoutEffect, useRef } from 'react';
import { reducedMotion } from '@/effects/DeepSpace';

// The HUD and review are mutually exclusive. Move just the new interactive
// rail from the last HUD bounds, without a screenshot or a second visible rail.
export function useRailTransfer(active: boolean, finished: boolean) {
  const root = useRef<HTMLDivElement>(null);
  const origin = useRef<DOMRect | null>(null);
  useLayoutEffect(() => {
    const rail = root.current?.querySelector<HTMLElement>('.route-rail');
    if (!active || !rail) {
      origin.current = null;
      return;
    }
    if (!finished) {
      const measure = () => { origin.current = rail.getBoundingClientRect(); };
      measure();
      const observer = new ResizeObserver(measure);
      observer.observe(rail);
      if (rail.parentElement) observer.observe(rail.parentElement);
      window.addEventListener('resize', measure);
      return () => {
        observer.disconnect();
        window.removeEventListener('resize', measure);
      };
    }
    const from = origin.current;
    if (!from?.width || !from.height || reducedMotion() || !rail.animate) return;
    const to = rail.getBoundingClientRect();
    if (!to.width || !to.height) return;
    const dx = from.left - to.left;
    const dy = from.top - to.top;
    const animation = rail.animate([
      { transform: `translate(${dx}px,${dy}px) scale(${from.width / to.width},${from.height / to.height})` },
      { transform: 'none' },
    ], { duration: 380, easing: 'cubic-bezier(.22,.75,.22,1)' });
    return () => animation.cancel();
  }, [active, finished]);
  return root;
}
