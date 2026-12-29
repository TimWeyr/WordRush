import { useEffect, useRef, type CSSProperties } from 'react';
import type { Item } from '@/types/content.types';

interface ChapterFilmstripProps {
  items: Item[];
  activeId: string | null;
  accent: string;
  onSelect: (itemId: string) => void;
}

export function ChapterFilmstrip({ items, activeId, accent, onSelect }: ChapterFilmstripProps) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const rafRef = useRef(0);
  const dragRef = useRef({ pointer: -1, x: 0, left: 0, lastX: 0, vx: 0, moved: false });

  useEffect(() => {
    if (!activeId || !scrollerRef.current) return;
    const escaped = typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
      ? CSS.escape(activeId)
      : activeId.replace(/"/g, '\\"');
    const card = scrollerRef.current.querySelector<HTMLElement>(`[data-film-id="${escaped}"]`);
    card?.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' });
  }, [activeId]);

  useEffect(() => {
    const step = () => {
      const drag = dragRef.current;
      const scroller = scrollerRef.current;
      if (scroller && drag.pointer < 0 && Math.abs(drag.vx) > 0.4) {
        scroller.scrollLeft -= drag.vx;
        drag.vx *= 0.92;
        rafRef.current = requestAnimationFrame(step);
      } else {
        rafRef.current = 0;
      }
    };
    const onUp = () => {
      if (dragRef.current.pointer < 0) return;
      dragRef.current.pointer = -1;
      cancelAnimationFrame(rafRef.current);
      if (Math.abs(dragRef.current.vx) > 0.4) {
        rafRef.current = requestAnimationFrame(step);
      }
    };
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      cancelAnimationFrame(rafRef.current);
    };
  }, []);

  return (
    <div
      className="editor-filmstrip"
      ref={scrollerRef}
      style={{ '--film-accent': accent } as CSSProperties}
      onPointerDown={event => {
        if (event.pointerType !== 'mouse' || event.button !== 0) return;
        const scroller = scrollerRef.current;
        if (!scroller) return;
        cancelAnimationFrame(rafRef.current);
        rafRef.current = 0;
        dragRef.current = {
          pointer: event.pointerId,
          x: event.clientX,
          left: scroller.scrollLeft,
          lastX: event.clientX,
          vx: 0,
          moved: false,
        };
      }}
      onPointerMove={event => {
        const drag = dragRef.current;
        const scroller = scrollerRef.current;
        if (!scroller || drag.pointer !== event.pointerId) return;
        const dx = event.clientX - drag.x;
        if (Math.abs(dx) > 5) {
          drag.moved = true;
          event.preventDefault();
        }
        drag.vx = event.clientX - drag.lastX;
        drag.lastX = event.clientX;
        scroller.scrollLeft = drag.left - dx;
      }}
    >
      {items.map(item => {
        const active = item.id === activeId;
        const broken = !item.base.word || item.correct.length === 0 || item.correct.some(entry => !entry.entry.word);
        return (
          <button
            key={item.id}
            type="button"
            data-film-id={item.id}
            aria-current={active ? 'true' : undefined}
            className={`editor-film-card${active ? ' editor-film-card--active' : ''}${broken ? ' editor-film-card--broken' : ''}`}
            onClick={() => {
              if (dragRef.current.moved) {
                dragRef.current.moved = false;
                return;
              }
              onSelect(item.id);
            }}
          >
            <span className="editor-film-id">{item.id}</span>
            <span className="editor-film-word">{item.base.word || '—'}</span>
          </button>
        );
      })}
    </div>
  );
}
