import { useId, useMemo, useState } from 'react';
import type { Item, Theme, Universe } from '@/types/content.types';
import { validateItems } from './editorValidation';

const COLLATOR = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

export interface ThemeRoundCount {
  total: number;
  published: number;
}

/* ==========================================================================
   Level 0: Universes Overview Table (when no universe is selected)
   ========================================================================== */
interface UniverseOverviewTableProps {
  universes: Universe[];
  onSelectUniverse: (universeId: string) => void;
  onCreateUniverse?: () => void;
}

export function UniverseOverviewTable({
  universes,
  onSelectUniverse,
  onCreateUniverse,
}: UniverseOverviewTableProps) {
  const [search, setSearch] = useState('');
  const headingId = useId();

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = q
      ? universes.filter(
          (u) =>
            u.name.toLowerCase().includes(q) ||
            u.id.toLowerCase().includes(q) ||
            (u.description ?? '').toLowerCase().includes(q),
        )
      : universes;
    return [...list].sort((a, b) => COLLATOR.compare(a.name || a.id, b.name || b.id));
  }, [universes, search]);

  const totalThemes = useMemo(
    () => universes.reduce((sum, u) => sum + (u.themes?.length ?? 0), 0),
    [universes],
  );

  return (
    <section className="editor-overview" aria-labelledby={headingId}>
      <div className="editor-overview-header">
        <div className="editor-overview-heading">
          <h2 id={headingId} className="editor-overview-title">
            🌌 Universen
          </h2>
          <p className="editor-overview-subtitle">
            Wähle ein Universum per Klick oder über die Baumstruktur links.
          </p>
          <div className="editor-overview-kpis">
            <span className="editor-overview-kpi">Universen: <strong>{universes.length}</strong></span>
            <span className="editor-overview-kpi">Themen gesamt: <strong>{totalThemes}</strong></span>
          </div>
        </div>
        <div className="editor-overview-toolbar">
          <div className="editor-overview-search-wrap">
            <input
              type="text"
              className="editor-overview-search"
              placeholder="🔍 Universen filtern..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="Universen filtern"
            />
            {search && (
              <button
                type="button"
                className="editor-overview-search-clear"
                onClick={() => setSearch('')}
                aria-label="Suche leeren"
              >
                ×
              </button>
            )}
          </div>
          {onCreateUniverse && (
            <button type="button" className="editor-button small primary" onClick={onCreateUniverse}>
              + Neues Universum
            </button>
          )}
        </div>
      </div>

      <div tabIndex={0} role="region" aria-labelledby={headingId} className="editor-overview-table-wrap">
        {filtered.length === 0 ? (
          <div className="editor-overview-empty">Keine Universen gefunden.</div>
        ) : (
          <table className="editor-overview-table">
            <thead>
              <tr>
                <th scope="col">Universum</th>
                <th scope="col">Beschreibung</th>
                <th scope="col">Themen</th>
                <th scope="col">Sprache</th>
                <th scope="col">Aktion</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((u) => {
                const bg = u.backgroundGradient?.length
                  ? `linear-gradient(180deg, ${u.backgroundGradient[0]}, ${u.backgroundGradient[1] || u.colorPrimary})`
                  : u.colorPrimary || '#4a90e2';
                return (
                  <tr key={u.id} onClick={() => onSelectUniverse(u.id)}>
                    <th scope="row">
                      <div className="editor-overview-name-cell">
                        <span className="editor-overview-swatch" style={{ background: bg }} aria-hidden="true" />
                        {u.icon && <span className="editor-overview-icon" aria-hidden="true">{u.icon}</span>}
                        <div className="editor-overview-name-stack">
                          <button
                            type="button"
                            className="editor-overview-primary-btn"
                            onClick={(e) => {
                              e.stopPropagation();
                              onSelectUniverse(u.id);
                            }}
                          >
                            {u.name || u.id}
                          </button>
                          <span className="editor-overview-id">{u.id}</span>
                        </div>
                      </div>
                    </th>
                    <td data-label="Beschreibung">
                      <div className="editor-overview-desc" title={u.description || ''}>
                        {u.description || '—'}
                      </div>
                    </td>
                    <td data-label="Themen" className="editor-overview-num">
                      {u.themes?.length ?? 0}
                    </td>
                    <td data-label="Sprache">{(u.language || 'de').toUpperCase()}</td>
                    <td data-label="Aktion">
                      <button
                        type="button"
                        className="editor-button small"
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectUniverse(u.id);
                        }}
                      >
                        Öffnen →
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
}

/* ==========================================================================
   Level 1: Themes Overview Table (Universe selected, no Theme yet)
   ========================================================================== */
interface ThemeOverviewTableProps {
  universe: Universe;
  themes: Theme[];
  loading: boolean;
  roundCountsByTheme: Record<string, ThemeRoundCount>;
  statsLoading: boolean;
  onSelectTheme: (themeId: string) => void;
  onCreateTheme?: () => void;
}

export function ThemeOverviewTable({
  universe,
  themes,
  loading,
  roundCountsByTheme,
  statsLoading,
  onSelectTheme,
  onCreateTheme,
}: ThemeOverviewTableProps) {
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<'order' | 'name' | 'chapters' | 'rounds'>('order');
  const headingId = useId();

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const mapped = themes.map((theme, idx) => {
      const chapterIds = Object.keys(theme.chapters);
      const chapterTitles = chapterIds.map((id) => theme.chapters[id]?.title || id);
      const counts = roundCountsByTheme[theme.id];
      return {
        theme,
        idx,
        chapterCount: chapterIds.length,
        chapterPreview: chapterTitles.slice(0, 3).join(', '),
        totalRounds: counts?.total ?? null,
        publishedRounds: counts?.published ?? null,
      };
    });

    const filtered = q
      ? mapped.filter(
          (r) =>
            (r.theme.name || '').toLowerCase().includes(q) ||
            r.theme.id.toLowerCase().includes(q) ||
            (r.theme.description || '').toLowerCase().includes(q) ||
            r.chapterPreview.toLowerCase().includes(q),
        )
      : mapped;

    return [...filtered].sort((a, b) => {
      switch (sortBy) {
        case 'name':
          return COLLATOR.compare(a.theme.name || a.theme.id, b.theme.name || b.theme.id);
        case 'chapters':
          return b.chapterCount - a.chapterCount || COLLATOR.compare(a.theme.id, b.theme.id);
        case 'rounds':
          return (b.totalRounds ?? -1) - (a.totalRounds ?? -1) || COLLATOR.compare(a.theme.id, b.theme.id);
        default:
          return a.idx - b.idx;
      }
    });
  }, [themes, search, sortBy, roundCountsByTheme]);

  const totalChapters = useMemo(
    () => themes.reduce((sum, t) => sum + Object.keys(t.chapters).length, 0),
    [themes],
  );
  const totalRounds = useMemo(
    () => Object.values(roundCountsByTheme).reduce((sum, c) => sum + c.total, 0),
    [roundCountsByTheme],
  );

  return (
    <section className="editor-overview" aria-labelledby={headingId}>
      <div className="editor-overview-header">
        <div className="editor-overview-heading">
          <h2 id={headingId} className="editor-overview-title">
            {universe.icon ? <span aria-hidden="true">{universe.icon}</span> : '🪐'}
            <span>{universe.name} · Themen</span>
          </h2>
          {universe.description && <p className="editor-overview-subtitle">{universe.description}</p>}
          <div className="editor-overview-kpis">
            <span className="editor-overview-kpi">Themen: <strong>{themes.length}</strong></span>
            <span className="editor-overview-kpi">Kapitel: <strong>{totalChapters}</strong></span>
            <span className="editor-overview-kpi">
              Runden: <strong>{statsLoading ? 'lädt…' : totalRounds}</strong>
            </span>
          </div>
        </div>
        <div className="editor-overview-toolbar">
          <div className="editor-overview-search-wrap">
            <input
              type="text"
              className="editor-overview-search"
              placeholder="🔍 Themen filtern..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="Themen filtern"
            />
            {search && (
              <button
                type="button"
                className="editor-overview-search-clear"
                onClick={() => setSearch('')}
                aria-label="Suche leeren"
              >
                ×
              </button>
            )}
          </div>
          <select
            className="editor-form-select"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'order' | 'name' | 'chapters' | 'rounds')}
            aria-label="Themen sortieren"
            style={{ width: 'auto', padding: '0.48rem 0.65rem', fontSize: '0.84rem' }}
          >
            <option value="order">Sortieren: Reihenfolge</option>
            <option value="name">Sortieren: Name</option>
            <option value="chapters">Sortieren: Kapitel</option>
            <option value="rounds">Sortieren: Runden</option>
          </select>
          {onCreateTheme && (
            <button type="button" className="editor-button small primary" onClick={onCreateTheme}>
              + Neues Thema
            </button>
          )}
        </div>
      </div>

      <div tabIndex={0} role="region" aria-labelledby={headingId} className="editor-overview-table-wrap">
        {loading ? (
          <div className="editor-overview-empty">⏳ Themen werden geladen…</div>
        ) : rows.length === 0 ? (
          <div className="editor-overview-empty">
            {themes.length === 0 ? 'Noch keine Themen in diesem Universum.' : 'Keine Themen passen zur Suche.'}
          </div>
        ) : (
          <table className="editor-overview-table">
            <thead>
              <tr>
                <th scope="col">Thema</th>
                <th scope="col">Beschreibung</th>
                <th scope="col">Kapitel</th>
                <th scope="col">Runden</th>
                <th scope="col">Aktion</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ theme, chapterCount, chapterPreview, totalRounds: tTotal, publishedRounds: tPub }) => {
                const grad = theme.backgroundGradient?.length
                  ? `linear-gradient(180deg, ${theme.backgroundGradient[0]}, ${theme.backgroundGradient[1] || theme.colorPrimary})`
                  : theme.colorPrimary || '#4a90e2';
                const drafts = tTotal !== null && tPub !== null ? tTotal - tPub : 0;
                return (
                  <tr key={theme.id} onClick={() => onSelectTheme(theme.id)}>
                    <th scope="row">
                      <div className="editor-overview-name-cell">
                        <span className="editor-overview-swatch" style={{ background: grad }} aria-hidden="true" />
                        {theme.icon && <span className="editor-overview-icon" aria-hidden="true">{theme.icon}</span>}
                        <div className="editor-overview-name-stack">
                          <button
                            type="button"
                            className="editor-overview-primary-btn"
                            onClick={(e) => {
                              e.stopPropagation();
                              onSelectTheme(theme.id);
                            }}
                          >
                            {theme.name || theme.id}
                          </button>
                          <span className="editor-overview-id">{theme.id}</span>
                        </div>
                      </div>
                    </th>
                    <td data-label="Beschreibung">
                      <div className="editor-overview-desc" title={theme.description || chapterPreview}>
                        {theme.description || chapterPreview || '—'}
                      </div>
                    </td>
                    <td data-label="Kapitel" className="editor-overview-num">
                      {chapterCount}
                    </td>
                    <td data-label="Runden">
                      {tTotal === null ? (
                        <span style={{ opacity: 0.5 }}>{statsLoading ? '…' : '—'}</span>
                      ) : (
                        <div className="editor-overview-badges">
                          <span className="editor-overview-num">{tTotal}</span>
                          {tTotal > 0 && (
                            <span className="editor-overview-kpi editor-overview-kpi--ok" title="Veröffentlicht">
                              ✓ {tPub}
                            </span>
                          )}
                          {drafts > 0 && (
                            <span className="editor-overview-kpi editor-overview-kpi--warn" title="Entwürfe">
                              ✎ {drafts}
                            </span>
                          )}
                        </div>
                      )}
                    </td>
                    <td data-label="Aktion">
                      <button
                        type="button"
                        className="editor-button small"
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectTheme(theme.id);
                        }}
                      >
                        Öffnen →
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
}

/* ==========================================================================
   Level 2: Chapters Overview Table (Theme selected, no Chapter yet)
   ========================================================================== */
interface ChapterOverviewTableProps {
  theme: Theme;
  chapterItems: Item[];
  loading: boolean;
  onSelectChapter: (chapterId: string) => void;
  onCreateChapter?: () => void;
}

export function ChapterOverviewTable({
  theme,
  chapterItems,
  loading,
  onSelectChapter,
  onCreateChapter,
}: ChapterOverviewTableProps) {
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<'order' | 'title' | 'rounds' | 'issues'>('order');
  const headingId = useId();

  const chapterRows = useMemo(() => {
    const byChapter = new Map<string, Item[]>();
    for (const item of chapterItems) {
      const bucket = byChapter.get(item.chapter) ?? [];
      bucket.push(item);
      byChapter.set(item.chapter, bucket);
    }

    return Object.entries(theme.chapters).map(([chapterId, cfg], idx) => {
      const items = byChapter.get(chapterId) ?? [];
      const published = items.filter((i) => i.published !== false).length;
      const drafts = items.length - published;
      let minLevel = Infinity;
      let maxLevel = -Infinity;
      for (const item of items) {
        if (typeof item.level === 'number') {
          if (item.level < minLevel) minLevel = item.level;
          if (item.level > maxLevel) maxLevel = item.level;
        }
      }
      const levelRange =
        items.length === 0 || !Number.isFinite(minLevel)
          ? '—'
          : minLevel === maxLevel
            ? `Lvl ${minLevel}`
            : `Lvl ${minLevel}–${maxLevel}`;
      const validation = items.length > 0 ? validateItems(items) : { errorCount: 0, warningCount: 0 };
      return {
        chapterId,
        cfg,
        idx,
        title: cfg.title || chapterId,
        total: items.length,
        published,
        drafts,
        levelRange,
        errorCount: validation.errorCount,
        warningCount: validation.warningCount,
      };
    });
  }, [theme.chapters, chapterItems]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = q
      ? chapterRows.filter(
          (r) => r.title.toLowerCase().includes(q) || r.chapterId.toLowerCase().includes(q),
        )
      : chapterRows;
    return [...list].sort((a, b) => {
      switch (sortBy) {
        case 'title':
          return COLLATOR.compare(a.title, b.title);
        case 'rounds':
          return b.total - a.total || COLLATOR.compare(a.title, b.title);
        case 'issues':
          return (
            b.errorCount - a.errorCount ||
            b.warningCount - a.warningCount ||
            COLLATOR.compare(a.title, b.title)
          );
        default:
          return a.idx - b.idx;
      }
    });
  }, [chapterRows, search, sortBy]);

  const totals = useMemo(() => {
    let rounds = 0;
    let published = 0;
    let drafts = 0;
    let errors = 0;
    let warnings = 0;
    for (const r of chapterRows) {
      rounds += r.total;
      published += r.published;
      drafts += r.drafts;
      errors += r.errorCount;
      warnings += r.warningCount;
    }
    return { rounds, published, drafts, errors, warnings };
  }, [chapterRows]);

  return (
    <section className="editor-overview" aria-labelledby={headingId}>
      <div className="editor-overview-header">
        <div className="editor-overview-heading">
          <h2 id={headingId} className="editor-overview-title">
            {theme.icon ? <span aria-hidden="true">{theme.icon}</span> : '🌙'}
            <span>{theme.name || theme.id} · Kapitel</span>
          </h2>
          {theme.description && <p className="editor-overview-subtitle">{theme.description}</p>}
          <div className="editor-overview-kpis">
            <span className="editor-overview-kpi">Kapitel: <strong>{chapterRows.length}</strong></span>
            <span className="editor-overview-kpi">
              Runden: <strong>{loading ? 'lädt…' : totals.rounds}</strong>
            </span>
            {!loading && (
              <>
                <span className="editor-overview-kpi editor-overview-kpi--ok">
                  ✓ Veröffentlicht: <strong>{totals.published}</strong>
                </span>
                {totals.drafts > 0 && (
                  <span className="editor-overview-kpi editor-overview-kpi--warn">
                    ✎ Entwürfe: <strong>{totals.drafts}</strong>
                  </span>
                )}
                {totals.errors > 0 && (
                  <span className="editor-overview-kpi editor-overview-kpi--err">
                    ❌ Fehler: <strong>{totals.errors}</strong>
                  </span>
                )}
                {totals.warnings > 0 && (
                  <span className="editor-overview-kpi editor-overview-kpi--warn">
                    ⚠️ Warnungen: <strong>{totals.warnings}</strong>
                  </span>
                )}
              </>
            )}
          </div>
        </div>
        <div className="editor-overview-toolbar">
          <div className="editor-overview-search-wrap">
            <input
              type="text"
              className="editor-overview-search"
              placeholder="🔍 Kapitel filtern..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="Kapitel filtern"
            />
            {search && (
              <button
                type="button"
                className="editor-overview-search-clear"
                onClick={() => setSearch('')}
                aria-label="Suche leeren"
              >
                ×
              </button>
            )}
          </div>
          <select
            className="editor-form-select"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'order' | 'title' | 'rounds' | 'issues')}
            aria-label="Kapitel sortieren"
            style={{ width: 'auto', padding: '0.48rem 0.65rem', fontSize: '0.84rem' }}
          >
            <option value="order">Sortieren: Reihenfolge</option>
            <option value="title">Sortieren: Titel</option>
            <option value="rounds">Sortieren: Runden</option>
            <option value="issues">Sortieren: Probleme</option>
          </select>
          {onCreateChapter && (
            <button type="button" className="editor-button small primary" onClick={onCreateChapter}>
              + Neues Kapitel
            </button>
          )}
        </div>
      </div>

      <div tabIndex={0} role="region" aria-labelledby={headingId} className="editor-overview-table-wrap">
        {filteredRows.length === 0 ? (
          <div className="editor-overview-empty">
            {chapterRows.length === 0 ? 'Noch keine Kapitel in diesem Thema.' : 'Keine Kapitel passen zur Suche.'}
          </div>
        ) : (
          <table className="editor-overview-table">
            <thead>
              <tr>
                <th scope="col">Kapitel</th>
                <th scope="col">Runden</th>
                <th scope="col">Status</th>
                <th scope="col">Level</th>
                <th scope="col">Qualität</th>
                <th scope="col">Gameplay</th>
                <th scope="col">Aktion</th>
              </tr>
            </thead>
            <tbody>
              {filteredRows.map((row) => {
                const bg = row.cfg.backgroundGradient?.length
                  ? `linear-gradient(180deg, ${row.cfg.backgroundGradient[0]}, ${row.cfg.backgroundGradient[1] || row.cfg.backgroundGradient[0]})`
                  : theme.backgroundGradient?.[0] || theme.colorPrimary || '#4a90e2';
                const waveSec = row.cfg.waveDuration ? `${Math.round(row.cfg.waveDuration / 1000)}s` : '30s';
                const spawnRate = row.cfg.spawnRate != null ? `${row.cfg.spawnRate.toFixed(1)}/s` : '1.0/s';
                return (
                  <tr key={row.chapterId} onClick={() => onSelectChapter(row.chapterId)}>
                    <th scope="row">
                      <div className="editor-overview-name-cell">
                        <span className="editor-overview-swatch" style={{ background: bg }} aria-hidden="true" />
                        <div className="editor-overview-name-stack">
                          <button
                            type="button"
                            className="editor-overview-primary-btn"
                            onClick={(e) => {
                              e.stopPropagation();
                              onSelectChapter(row.chapterId);
                            }}
                          >
                            {row.title}
                          </button>
                          <span className="editor-overview-id">{row.chapterId}</span>
                        </div>
                      </div>
                    </th>
                    <td data-label="Runden" className="editor-overview-num">
                      {loading ? '…' : row.total}
                    </td>
                    <td data-label="Status">
                      {loading ? (
                        <span style={{ opacity: 0.5 }}>…</span>
                      ) : row.total === 0 ? (
                        <span style={{ opacity: 0.5 }}>leer</span>
                      ) : (
                        <div className="editor-overview-badges">
                          <span className="editor-overview-kpi editor-overview-kpi--ok" title="Veröffentlicht">
                            ✓ {row.published}
                          </span>
                          {row.drafts > 0 && (
                            <span className="editor-overview-kpi editor-overview-kpi--warn" title="Entwürfe">
                              ✎ {row.drafts}
                            </span>
                          )}
                        </div>
                      )}
                    </td>
                    <td data-label="Level" className="editor-overview-num">
                      {loading ? '…' : row.levelRange}
                    </td>
                    <td data-label="Qualität">
                      {loading ? (
                        <span style={{ opacity: 0.5 }}>…</span>
                      ) : row.total === 0 ? (
                        <span style={{ opacity: 0.5 }}>—</span>
                      ) : row.errorCount === 0 && row.warningCount === 0 ? (
                        <span className="editor-overview-kpi editor-overview-kpi--ok">✅ OK</span>
                      ) : (
                        <div className="editor-overview-badges">
                          {row.errorCount > 0 && (
                            <span className="editor-overview-kpi editor-overview-kpi--err">❌ {row.errorCount}</span>
                          )}
                          {row.warningCount > 0 && (
                            <span className="editor-overview-kpi editor-overview-kpi--warn">⚠️ {row.warningCount}</span>
                          )}
                        </div>
                      )}
                    </td>
                    <td data-label="Gameplay" style={{ fontSize: '0.8rem', opacity: 0.72, whiteSpace: 'nowrap' }}>
                      {spawnRate} · {waveSec}
                    </td>
                    <td data-label="Aktion">
                      <button
                        type="button"
                        className="editor-button small"
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectChapter(row.chapterId);
                        }}
                      >
                        Öffnen →
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
}
