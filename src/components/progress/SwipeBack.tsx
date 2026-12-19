import { useEffect, useEffectEvent, useRef, type RefObject } from 'react';
import css from './OrbitStats.module.css';

const edge = 36;
const distance = 64;

interface Props {
  dialog: RefObject<HTMLDialogElement | null>;
  onBack: () => void;
}

export function SwipeBack({ dialog, onBack }: Props) {
  const cue = useRef<HTMLSpanElement>(null);
  const back = useEffectEvent(onBack);

  useEffect(() => {
    const panel = dialog.current!;
    const arrow = cue.current!;
    let start: Touch | undefined;
    let dragging = false;

    function reset() {
      start = undefined;
      dragging = false;
      arrow.style.removeProperty('--pull');
      delete arrow.dataset.ready;
    }

    function begin(event: TouchEvent) {
      if (start) reset();
      const target = event.target;
      const touch = event.touches[0];
      if (event.touches.length !== 1 || touch.clientX > edge || !(target instanceof Element)
        || target.closest('input, select, textarea, [role="slider"]')) return;
      start = touch;
      // Reserve only the empty outer gutter for browsers that claim the edge at touchstart.
      if (touch.clientX < 14 && event.cancelable && !target.closest('button, a, summary')) {
        event.preventDefault();
      }
    }

    function move(event: TouchEvent) {
      if (!start) return;
      const touch = event.touches[0];
      if (event.touches.length !== 1 || touch.identifier !== start.identifier) return reset();
      const dx = touch.clientX - start.clientX;
      const dy = Math.abs(touch.clientY - start.clientY);
      if (Math.max(Math.abs(dx), dy) < 8 && !dragging) return;
      if (dx < dy * 1.5) return reset();
      dragging = true;
      arrow.style.top = start.clientY + 'px';
      arrow.style.setProperty('--pull', String(Math.min(1, dx / distance)));
      arrow.dataset.ready = String(dx >= distance);
    }

    function end(event: TouchEvent) {
      if (!start) return;
      const touch = event.changedTouches[0];
      const dx = touch.clientX - start.clientX;
      const commit = !event.touches.length && touch.identifier === start.identifier
        && dx >= distance && dx >= Math.abs(touch.clientY - start.clientY) * 1.5;
      // A swipe starting on a row must never also activate that row.
      if ((dragging || commit) && event.cancelable) event.preventDefault();
      reset();
      if (commit) back();
    }

    panel.addEventListener('touchstart', begin, {passive:false});
    panel.addEventListener('touchmove', move, {passive:true});
    panel.addEventListener('touchend', end, {passive:false});
    panel.addEventListener('touchcancel', reset);
    return () => {
      panel.removeEventListener('touchstart', begin);
      panel.removeEventListener('touchmove', move);
      panel.removeEventListener('touchend', end);
      panel.removeEventListener('touchcancel', reset);
    };
  }, [dialog]);

  return <span aria-hidden ref={cue} className={css.swipeBack}>‹</span>;
}
