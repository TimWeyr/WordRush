import { useLayoutEffect, useRef } from 'react';
import { makeNotice, plainContext, type FlightNotice } from '@/logic/flightFeedback';
import type { ContextEventData } from '@/types/game.types';
import type { GameplaySettings } from '@/types/progress.types';
import { FeedbackOptions } from './FeedbackOptions';
import './ContextPauseOverlay.css';

export interface ContextPauseOverlayProps {
  data: ContextEventData | FlightNotice;
  onDismiss: () => void;
  onExpand?: () => void;
  settings?: GameplaySettings;
  onChange?: (settings: GameplaySettings) => void;
  screenWidth?: number;
  screenHeight?: number;
}

const points = new Intl.NumberFormat('de-DE', { signDisplay: 'exceptZero' });

function highlightWord(context: string, word: string) {
  if (!word) return context;
  const escaped = word.replace(/[.*+?^$}{()|[\]\\]/g, '\\$&');
  return context.split(new RegExp('(' + escaped + ')', 'gi')).map((part, index) =>
    index % 2 ? <mark key={index}>{part}</mark> : part);
}

export function ContextPauseOverlay({ data, onDismiss, onExpand, settings, onChange }: ContextPauseOverlayProps) {
  const notice = 'headline' in data ? data : makeNotice(data);
  const { action, headline, hint, error, pointsChange } = notice;
  const dialog = useRef<HTMLDialogElement>(null);
  const compact = !!onExpand;
  useLayoutEffect(() => {
    const node = dialog.current;
    if (!node) return;
    node.showModal();
    return () => node.close();
  }, [compact]);

  // Accumulate actual foreground exposure across the banner and its reader.
  useLayoutEffect(() => {
    if (!action) return;
    let since = document.hidden ? null : performance.now();
    const settle = () => {
      if (since !== null) action.feedbackDurationMs = (action.feedbackDurationMs ?? 0) +
        Math.round(performance.now() - since);
      since = document.hidden ? null : performance.now();
    };
    document.addEventListener('visibilitychange', settle);
    return () => {
      document.removeEventListener('visibilitychange', settle);
      settle();
    };
  }, [action, compact]);

  const score = <b className="notice-points">{points.format(pointsChange)}</b>;
  if (onExpand) {
    return <button type="button" className="flight-notice" onClick={onExpand}
      data-error={error} data-side={data.position.x > window.innerWidth / 2 ? "left" : "right"} aria-label={headline + '. ' + hint + '. Erklärung und Hinweise öffnen'}>
      <span className="notice-copy" aria-live="polite">
        <strong>{headline}</strong><span>{hint}</span>
      </span>
      <span className="notice-more">{score}<span>Info ›</span></span>
    </button>;
  }
  const context = plainContext(data.context);
  return <dialog ref={dialog} className="context-pause-content" data-error={error}
    aria-label="Erklärung" onCancel={event => {event.preventDefault(); onDismiss();}}>
    <div className="notice-body">
      <div className="notice-label">{action?.base || 'Hinweis'} {score}</div>
      <h2>{headline}</h2>
      {hint !== context && <strong>{hint}</strong>}
      {context && <p>{highlightWord(context, data.word)}</p>}
      {notice.streakBroken && !!notice.previousStreak && <p>Serie beendet · {notice.previousStreak} in Folge</p>}
      {settings && onChange && <FeedbackOptions settings={settings} onChange={onChange} />}
    </div>
    <button className="notice-resume" onClick={onDismiss}>Weiterfliegen →</button>
  </dialog>;
}
