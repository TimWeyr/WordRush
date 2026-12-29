import { describe, expect, it } from 'vitest';
import { renderContextPreviewHtml } from './contextMarkupHtml';

describe('contextMarkupHtml', () => {
  it('escapes raw HTML characters to prevent injection', () => {
    const html = renderContextPreviewHtml('<img src=x onerror=alert(1)>', false);
    expect(html).not.toContain('<img');
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
  });

  it('renders sequential numbers for ordered *- lists and inline markup data-types', () => {
    const html = renderContextPreviewHtml('*- **Erster** {Lücke}\n*- ==Zweiter== (Abk)[Langform]', false);
    expect(html).toContain('data-marker="*-"');
    expect(html).toContain('>1.<');
    expect(html).toContain('>2.<');
    expect(html).toContain('data-type="gap"');
    expect(html).toContain('data-type="highlight"');
    expect(html).toContain('data-type="abbr"');
    expect(html).toContain('data-expansion="Langform"');
  });

  it('renders collapsed single-line wrapper without throwing on empty input', () => {
    expect(renderContextPreviewHtml('', true)).toBe('');
    const html = renderContextPreviewHtml('# Titel\nZeile 2', true);
    expect(html).toContain('data-block-type="h1"');
    expect(html).toContain('white-space:nowrap');
    expect(html).not.toContain('Zeile 2');
  });
});
