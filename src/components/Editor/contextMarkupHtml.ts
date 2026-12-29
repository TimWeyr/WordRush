/**
 * Pure HTML-escaping renderer for DetailView's WYSIWYG context editor.
 * Replaces react-dom/server's renderToString to keep SSR runtime out of the client bundle.
 */

const BRACKET_CHIP_CSS =
  'padding:0.05rem 0.35rem;border-radius:4px;border:1px solid rgba(255,255,255,0.22);background:rgba(255,255,255,0.08);font-size:0.88em';
const GAP_CHIP_CSS =
  'border-bottom:2px dashed rgba(251,191,36,0.7);border-radius:2px;padding:0 0.05em;background:rgba(251,191,36,0.1)';
const CODE_INLINE_CSS =
  'font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;background:rgba(255,255,255,0.1);border:1px solid rgba(255,255,255,0.15);border-radius:3px;padding:0.05em 0.3em;font-size:0.88em';
const HIGHLIGHT_CSS =
  'background:rgba(253,224,71,0.28);border-radius:2px;padding:0 0.15em';
const ABBR_CHIP_CSS =
  'border-bottom:1px dotted rgba(96,165,250,0.75);cursor:help;border-radius:2px;padding:0 0.05em';

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function escapeAttr(text: string): string {
  return escapeHtml(text).replace(/"/g, '&quot;');
}

/** Shared markup rule: *+ / *- — not *italic* at this position */
function isSharedListMarkerAt(line: string, i: number): boolean {
  if (line[i] !== '*') return false;
  if (line.startsWith('**', i)) return false;
  let j = i + 1;
  while (j < line.length && (line[j] === '+' || line[j] === '-')) j++;
  if (j === i + 1) return false;
  return j < line.length && /\s/.test(line[j]);
}

function isListLine(line: string): boolean {
  return /^\s*\*(\++|-+)\s+/.test(line) || /^\s*\*\s+/.test(line);
}

function renderInlineHtml(line: string, baseOffset: number): string {
  let out = '';
  let i = 0;

  while (i < line.length) {
    // {Lückentext}
    if (line[i] === '{') {
      const close = line.indexOf('}', i + 1);
      if (close !== -1) {
        const inner = line.slice(i + 1, close);
        const innerStart = baseOffset + i + 1;
        out += `<span data-type="gap" style="${GAP_CHIP_CSS}">${renderInlineHtml(inner, innerStart)}</span>`;
        i = close + 1;
        continue;
      }
    }

    // (term)[Expansion]
    if (line[i] === '(') {
      const closeParen = line.indexOf(')', i + 1);
      if (closeParen !== -1 && line[closeParen + 1] === '[') {
        const closeBracket = line.indexOf(']', closeParen + 2);
        if (closeBracket !== -1) {
          const term = line.slice(i + 1, closeParen);
          const expansion = line.slice(closeParen + 2, closeBracket);
          const termStart = baseOffset + i + 1;
          const escExp = escapeAttr(expansion);
          out += `<span data-type="abbr" data-expansion="${escExp}" style="${ABBR_CHIP_CSS}" title="${escExp}">${renderInlineHtml(term, termStart)}</span>`;
          i = closeBracket + 1;
          continue;
        }
      }
    }

    // ==Highlight==
    if (line.startsWith('==', i)) {
      const close = line.indexOf('==', i + 2);
      if (close !== -1) {
        const inner = line.slice(i + 2, close);
        const innerStart = baseOffset + i + 2;
        out += `<mark data-type="highlight" style="${HIGHLIGHT_CSS}" data-sstart="${innerStart}" data-slen="${inner.length}">${escapeHtml(inner)}</mark>`;
        i = close + 2;
        continue;
      }
    }

    // `inline code`
    if (line[i] === '`') {
      const close = line.indexOf('`', i + 1);
      if (close !== -1 && close > i + 1) {
        const inner = line.slice(i + 1, close);
        const innerStart = baseOffset + i + 1;
        out += `<code data-type="code" style="${CODE_INLINE_CSS}" data-sstart="${innerStart}" data-slen="${inner.length}">${escapeHtml(inner)}</code>`;
        i = close + 1;
        continue;
      }
    }

    // **bold**
    if (line.startsWith('**', i)) {
      const close = line.indexOf('**', i + 2);
      if (close !== -1) {
        const inner = line.slice(i + 2, close);
        const innerStart = baseOffset + i + 2;
        out += `<strong><span data-sstart="${innerStart}" data-slen="${inner.length}">${escapeHtml(inner)}</span></strong>`;
        i = close + 2;
        continue;
      }
    }

    // *italic*
    if (line[i] === '*' && !line.startsWith('**', i) && !isSharedListMarkerAt(line, i)) {
      const close = line.indexOf('*', i + 1);
      if (close !== -1 && close > i + 1) {
        const inner = line.slice(i + 1, close);
        if (!inner.includes('*') && !inner.includes('\n')) {
          const innerStart = baseOffset + i + 1;
          out += `<em><span data-sstart="${innerStart}" data-slen="${inner.length}">${escapeHtml(inner)}</span></em>`;
          i = close + 1;
          continue;
        }
      }
    }

    // [Erklär-Chip]
    if (line[i] === '[') {
      const close = line.indexOf(']', i + 1);
      if (close !== -1) {
        const inner = line.slice(i + 1, close);
        const innerStart = baseOffset + i + 1;
        out += `<span data-type="bracket" style="${BRACKET_CHIP_CSS}" data-sstart="${innerStart}" data-slen="${inner.length}">${escapeHtml(inner)}</span>`;
        i = close + 1;
        continue;
      }
    }

    // Plain text run
    let j = i + 1;
    while (j < line.length) {
      const ch = line[j];
      if (ch === '{') break;
      if (ch === '(') {
        const cp = line.indexOf(')', j + 1);
        if (cp !== -1 && line[cp + 1] === '[') break;
      }
      if (line.startsWith('==', j)) break;
      if (ch === '`') break;
      if (line.startsWith('**', j)) break;
      if (ch === '[') break;
      if (ch === '*' && !line.startsWith('**', j)) {
        if (isSharedListMarkerAt(line, j)) break;
        const close = line.indexOf('*', j + 1);
        if (close !== -1 && close > j + 1) {
          const inner = line.slice(j + 1, close);
          if (!inner.includes('*') && !inner.includes('\n')) break;
        }
      }
      j++;
    }
    const run = line.slice(i, j);
    out += `<span data-sstart="${baseOffset + i}" data-slen="${run.length}">${escapeHtml(run)}</span>`;
    i = j;
  }

  return out;
}

function renderBulletLineHtml(line: string, lineStart: number, orderedIndex: number): string {
  const sm = line.match(/^(\s*)(\*(\++|-+))(\s+)(.*)$/);
  if (sm) {
    const [, indent, marker, , sp, rest] = sm;
    const isOrdered = /-/.test(marker);
    const glyph = isOrdered ? `${orderedIndex}.` : '•';
    const markerStart = lineStart + indent.length;
    const contentOffset = lineStart + indent.length + marker.length + sp.length;
    const indentHtml = indent ? `<span data-sstart="${lineStart}" data-slen="${indent.length}">${escapeHtml(indent)}</span>` : '';
    const spHtml = sp ? `<span data-sstart="${markerStart + marker.length}" data-slen="${sp.length}">${escapeHtml(sp)}</span>` : '';
    return `<span style="display:flex;gap:0.35rem;align-items:flex-start">${indentHtml}<span data-marker="${escapeAttr(marker)}" style="color:rgba(126,212,255,0.95);flex-shrink:0" data-sstart="${markerStart}" data-slen="${marker.length}">${glyph}</span>${spHtml}<span style="flex:1;min-width:0">${renderInlineHtml(rest, contentOffset)}</span></span>`;
  }

  const legacy = line.match(/^(\s*\*\s+)(.*)$/);
  if (!legacy) {
    return renderInlineHtml(line, lineStart);
  }
  const prefix = legacy[1];
  const rest = legacy[2];
  const starIdxInPrefix = prefix.indexOf('*');
  const beforeStar = prefix.slice(0, starIdxInPrefix);
  const afterStar = prefix.slice(starIdxInPrefix + 1);
  const beforeHtml = beforeStar ? `<span data-sstart="${lineStart}" data-slen="${beforeStar.length}">${escapeHtml(beforeStar)}</span>` : '';
  const afterHtml = afterStar ? `<span data-sstart="${lineStart + starIdxInPrefix + 1}" data-slen="${afterStar.length}">${escapeHtml(afterStar)}</span>` : '';
  return `<span style="display:flex;gap:0.35rem;align-items:flex-start">${beforeHtml}<span data-marker="*" style="color:rgba(126,212,255,0.95);flex-shrink:0" data-sstart="${lineStart + starIdxInPrefix}" data-slen="1">•</span>${afterHtml}<span style="flex:1;min-width:0">${renderInlineHtml(rest, lineStart + prefix.length)}</span></span>`;
}

export function renderContextPreviewHtml(text: string, collapsed: boolean): string {
  const normalized = (text || '').replace(/\\n/g, '\n');
  if (!normalized.length) return '';

  const lines: { line: string; start: number }[] = [];
  let pos = 0;
  const parts = normalized.split('\n');
  for (let i = 0; i < parts.length; i++) {
    lines.push({ line: parts[i], start: pos });
    pos += parts[i].length + (i < parts.length - 1 ? 1 : 0);
  }

  if (collapsed) {
    const first = lines[0]?.line ?? '';
    const firstStart = lines[0]?.start ?? 0;
    const isBullet = isListLine(first);
    const isH2c = first.startsWith('## ');
    const isH1c = !isH2c && first.startsWith('# ');
    const displayLine = isH2c ? first.slice(3) : isH1c ? first.slice(2) : first;
    const displayStart = isH2c ? firstStart + 3 : isH1c ? firstStart + 2 : firstStart;
    const blockAttr = isH2c ? ' data-block-type="h2"' : isH1c ? ' data-block-type="h1"' : '';
    const body = isBullet && !isH1c && !isH2c
      ? renderBulletLineHtml(first, firstStart, 1)
      : renderInlineHtml(displayLine, displayStart);
    return `<div${blockAttr} style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${body}</div>`;
  }

  let blocks = '';
  let orderedCounter = 0;
  for (let idx = 0; idx < lines.length; idx++) {
    const { line, start } = lines[idx];
    if (idx > 0) {
      const nlAt = lines[idx - 1].start + lines[idx - 1].line.length;
      blocks += `<span data-sstart="${nlAt}" data-slen="1">\n</span>`;
    }
    const isH2 = line.startsWith('## ');
    const isH1 = !isH2 && line.startsWith('# ');
    const isBullet = !isH1 && !isH2 && isListLine(line);
    if (isBullet && /^\s*\*-+\s+/.test(line)) {
      orderedCounter += 1;
    } else {
      orderedCounter = 0;
    }

    if (isH2) {
      blocks += `<div data-block-type="h2" class="ctx-h2">${renderInlineHtml(line.slice(3), start + 3)}</div>`;
    } else if (isH1) {
      blocks += `<div data-block-type="h1" class="ctx-h1">${renderInlineHtml(line.slice(2), start + 2)}</div>`;
    } else {
      const inner = isBullet ? renderBulletLineHtml(line, start, orderedCounter || 1) : renderInlineHtml(line, start);
      blocks += `<div>${inner}</div>`;
    }
  }
  return `<div style="white-space:pre-wrap">${blocks}</div>`;
}
