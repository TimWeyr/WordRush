// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { renderContextPreviewHtml } from '../contextMarkupHtml';
import { isBracketChipSpan, serializeInlineContent, serializeWysiwygDomToSource } from './markupSerializer';

function roundTrip(source: string, collapsed = false): string {
  const root = document.createElement('div');
  root.innerHTML = renderContextPreviewHtml(source, collapsed);
  return serializeWysiwygDomToSource(root);
}

describe('markupSerializer', () => {
  it('returns empty string for empty or whitespace-only roots', () => {
    const root = document.createElement('div');
    root.innerHTML = '<br />';
    expect(serializeWysiwygDomToSource(root)).toBe('');

    root.textContent = '  \u00a0  ';
    expect(serializeWysiwygDomToSource(root)).toBe('');
  });

  it('round-trips inline markup (bold, italic, highlight, code, gap, abbr, bracket)', () => {
    const src = 'Text **fett** *kursiv* ==mark== `code` {Lücke} (WHO)[World Health] [Chip]';
    expect(roundTrip(src)).toBe(src);
  });

  it('round-trips multiline headings and bullet lists', () => {
    const src = '# Titel\n## Untertitel\n*+ Positiv\n*- Negativ';
    expect(roundTrip(src)).toBe(src);
  });

  it('preserves first-line heading when collapsed', () => {
    expect(roundTrip('# Hauptüberschrift\nZweite Zeile', true)).toBe('# Hauptüberschrift');
    expect(roundTrip('## Unterüberschrift\nZweite Zeile', true)).toBe('## Unterüberschrift');
  });

  it('preserves text typed directly into an empty browser root or bare div', () => {
    const root = document.createElement('div');
    root.textContent = 'Direkt getippt';
    expect(serializeWysiwygDomToSource(root)).toBe('Direkt getippt');

    root.innerHTML = '<div>Browser <strong>fett</strong></div>';
    expect(serializeWysiwygDomToSource(root)).toBe('Browser fett');
    expect(serializeInlineContent(root.firstElementChild as HTMLElement)).toBe('Browser **fett**');
  });

  it('detects both modern data-type="bracket" and legacy border-styled bracket spans', () => {
    const modern = document.createElement('span');
    modern.setAttribute('data-type', 'bracket');
    expect(isBracketChipSpan(modern)).toBe(true);

    const legacy = document.createElement('span');
    legacy.setAttribute('style', 'border: 1px solid #fff;');
    expect(isBracketChipSpan(legacy)).toBe(true);

    const plain = document.createElement('span');
    expect(isBracketChipSpan(plain)).toBe(false);
  });
});
