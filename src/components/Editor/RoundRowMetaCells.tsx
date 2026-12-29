import React from 'react';
import type { Item } from '@/types/content.types';

const STREETSMARTS_APP_ORIGIN = 'https://streetsmarts.vercel.app';

function streetSmartsItemUrl(itemId: string): string {
  return `${STREETSMARTS_APP_ORIGIN}/?entry=${encodeURIComponent(itemId)}`;
}

interface ChapterBadgeInfo {
  color: string;
  name: string;
  id: string;
}

interface RoundRowMetaCellsProps {
  item: Item;
  rowSpan: number;
  verticalAlign: 'middle' | 'top';
  chapterInfo: ChapterBadgeInfo;
  isSelected: boolean;
  isSaving: boolean;
  isDeleting: boolean;
  onSave: (item: Item) => void;
  onDelete: (item: Item) => void;
  onSelectDetail: (itemId: string) => void;
  onOpenParser: (item: Item) => void;
  onQuickClone: (item: Item) => void;
  onToggleSelect: (itemId: string) => void;
  onCellChange: (itemId: string, path: string, value: unknown) => void;
}

export const RoundRowMetaCells = React.memo(function RoundRowMetaCells({
  item,
  rowSpan,
  verticalAlign,
  chapterInfo,
  isSelected,
  isSaving,
  isDeleting,
  onSave,
  onDelete,
  onSelectDetail,
  onOpenParser,
  onQuickClone,
  onToggleSelect,
  onCellChange,
}: RoundRowMetaCellsProps) {
  const busy = isSaving || isDeleting;

  return (
    <>
      <td
        rowSpan={rowSpan}
        style={{
          verticalAlign,
          borderRight: '2px solid rgba(255,255,255,0.2)',
          padding: '0.3rem',
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
          <button
            type="button"
            className="editor-button small"
            onClick={() => onSave(item)}
            disabled={busy}
            style={{
              padding: '0.3rem 0.4rem',
              fontSize: '0.7rem',
              width: '100%',
              background: busy ? 'rgba(100, 100, 100, 0.5)' : 'rgba(33, 150, 243, 0.3)',
              cursor: busy ? 'not-allowed' : 'pointer',
            }}
            title="Runde in Datenbank speichern"
            aria-label={`Runde ${item.id} speichern`}
          >
            {isSaving ? '⏳' : '💾'}
          </button>
          <button
            type="button"
            className="editor-button small danger"
            onClick={() => onDelete(item)}
            disabled={busy}
            style={{
              padding: '0.3rem 0.4rem',
              fontSize: '0.7rem',
              width: '100%',
              cursor: busy ? 'not-allowed' : 'pointer',
            }}
            title="Runde dauerhaft löschen"
            aria-label={`Runde ${item.id} löschen`}
          >
            {isDeleting ? '⏳' : '🗑️'}
          </button>
          <button
            type="button"
            className="editor-button small primary"
            onClick={() => onSelectDetail(item.id)}
            style={{ padding: '0.3rem 0.4rem', fontSize: '0.7rem', width: '100%' }}
            title="In Detailansicht bearbeiten"
            aria-label={`Runde ${item.id} in Detailansicht öffnen`}
          >
            ✏️
          </button>
          <button
            type="button"
            className="editor-button small"
            onClick={() => onOpenParser(item)}
            style={{ padding: '0.3rem 0.4rem', fontSize: '0.7rem', width: '100%' }}
            title="Im Text-Parser bearbeiten"
            aria-label={`Runde ${item.id} im Text-Parser bearbeiten`}
          >
            📝
          </button>
          <button
            type="button"
            className="editor-button small"
            onClick={() => onQuickClone(item)}
            style={{ padding: '0.3rem 0.4rem', fontSize: '0.7rem', width: '100%' }}
            title="Mit zufälligen Spawns klonen"
            aria-label={`Runde ${item.id} klonen`}
          >
            📋
          </button>
          <a
            href={streetSmartsItemUrl(item.id)}
            target="_blank"
            rel="noopener noreferrer"
            className="editor-button small"
            style={{
              padding: '0.3rem 0.4rem',
              fontSize: '0.7rem',
              width: '100%',
              textAlign: 'center',
              textDecoration: 'none',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              boxSizing: 'border-box',
            }}
            title="In StreetSmarts öffnen (?entry= Deep-Link)"
            aria-label={`Runde ${item.id} in StreetSmarts öffnen`}
          >
            🌐
          </a>
        </div>
      </td>

      <td
        rowSpan={rowSpan}
        style={{
          verticalAlign,
          borderRight: '1px solid rgba(255,255,255,0.1)',
          padding: '0.5rem 0.3rem',
          background: chapterInfo.color,
          textAlign: 'center',
        }}
      >
        <input
          type="checkbox"
          checked={isSelected}
          onChange={() => onToggleSelect(item.id)}
          style={{ width: '18px', height: '18px', cursor: 'pointer' }}
          title={`Kapitel: ${chapterInfo.name}\nID: ${chapterInfo.id}\n\n${item.id} auswählen`}
          aria-label={`Runde ${item.id} auswählen`}
        />
      </td>

      <td
        rowSpan={rowSpan}
        style={{
          fontFamily: 'monospace',
          fontSize: '0.7rem',
          verticalAlign,
          borderRight: '2px solid rgba(255,255,255,0.15)',
          padding: '0.4rem 0.3rem',
          background: 'rgba(33, 150, 243, 0.02)',
          color: 'rgba(255, 255, 255, 0.9)',
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', alignItems: 'center' }}>
          <div style={{ fontWeight: 500, fontSize: '0.75rem' }}>{item.id}</div>
          <select
            className="editor-table-input"
            value={item.level}
            onChange={(e) => onCellChange(item.id, 'level', parseInt(e.target.value, 10))}
            aria-label={`Level für ${item.id}`}
            style={{
              padding: '0.2rem',
              width: '50px',
              fontSize: '0.7rem',
              textAlign: 'center',
              fontWeight: 600,
            }}
          >
            {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((level) => (
              <option key={level} value={level}>
                {level}
              </option>
            ))}
          </select>
          <input
            type="checkbox"
            checked={item.published !== false}
            onChange={(e) => onCellChange(item.id, 'published', e.target.checked)}
            style={{ width: '16px', height: '16px', cursor: 'pointer' }}
            title={item.published !== false ? 'Veröffentlicht' : 'Entwurf'}
            aria-label={`Veröffentlicht-Status für ${item.id}`}
          />
          <div
            className="editor-game-toggle editor-game-toggle--compact"
            title="Spiel: S+W = beide, S = nur StreetSmarts, W = nur WordRush"
            role="group"
            aria-label={`Spiele für ${item.id}`}
          >
            {(['sw', 's', 'w'] as const).map((val) => {
              const current = item.game ?? 'sw';
              const active = current === val;
              const labels: Record<string, string> = { sw: 'S+W', s: 'S', w: 'W' };
              const titleText =
                val === 'sw' ? 'Beide Spiele' : val === 's' ? 'Nur StreetSmarts' : 'Nur WordRush';
              return (
                <button
                  key={val}
                  type="button"
                  className={`editor-game-toggle__btn editor-game-toggle__btn--${val}${active ? ' editor-game-toggle__btn--active' : ''}`}
                  title={titleText}
                  aria-pressed={active}
                  onClick={() => onCellChange(item.id, 'game', val)}
                >
                  {labels[val]}
                </button>
              );
            })}
          </div>
        </div>
      </td>
    </>
  );
});
