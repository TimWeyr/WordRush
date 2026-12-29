/**
 * Pure DOM <-> source-markup serializer & cursor mapping helpers for the
 * DetailView WYSIWYG context editor.
 */

/**
 * Place the cursor inside a WysiwygContextEditor root at a given source-string offset.
 * Used to restore cursor position after innerHTML is reset on Enter.
 */
export function placeCursorAtSourceOffset(root: HTMLElement, srcOffset: number): void {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
  let node: Element | null;
  while ((node = walker.nextNode() as Element | null)) {
    if (!(node instanceof HTMLElement)) continue;
    if (!node.hasAttribute('data-sstart')) continue;
    const s0 = parseInt(node.getAttribute('data-sstart')!, 10);
    const slen = parseInt(node.getAttribute('data-slen')!, 10);
    if (srcOffset < s0 || srcOffset > s0 + slen) continue;
    for (const child of Array.from(node.childNodes)) {
      if (child.nodeType !== Node.TEXT_NODE) continue;
      const charOff = srcOffset - s0;
      const textLen = (child as Text).nodeValue?.length ?? 0;
      if (charOff > textLen) continue;
      try {
        const range = document.createRange();
        range.setStart(child, charOff);
        range.collapse(true);
        const sel = window.getSelection();
        if (sel) {
          sel.removeAllRanges();
          sel.addRange(range);
        }
      } catch {
        /* ignore invalid DOM range */
      }
      return;
    }
  }
}

/**
 * Map browser selection inside a preview root to source string [start, end).
 *
 * Handles both TEXT_NODE endpoints (char offset) and ELEMENT_NODE endpoints
 * (child-index offset) that browsers produce at styled boundaries or after
 * keyboard/double-click selections.
 */
export function getSourceSelectionOffsets(root: HTMLElement | null): { start: number; end: number } | null {
  if (!root) return null;
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0) return null;
  const range = sel.getRangeAt(0);
  if (!root.contains(range.commonAncestorContainer)) return null;

  const textNodeSrcOff = (node: Text, charOff: number): number | null => {
    let el: HTMLElement | null = node.parentElement;
    while (el && el !== root && !el.hasAttribute('data-sstart')) el = el.parentElement;
    if (!el || !el.hasAttribute('data-sstart')) return null;
    const s0 = parseInt(el.getAttribute('data-sstart')!, 10);
    const slen = parseInt(el.getAttribute('data-slen')!, 10);
    if (charOff < 0 || charOff > slen) return null;
    return s0 + charOff;
  };

  const firstText = (node: Node): Text | null => {
    if (node.nodeType === Node.TEXT_NODE) return node as Text;
    for (let i = 0; i < node.childNodes.length; i++) {
      const t = firstText(node.childNodes[i]);
      if (t) return t;
    }
    return null;
  };

  const lastText = (node: Node): Text | null => {
    if (node.nodeType === Node.TEXT_NODE) return node as Text;
    for (let i = node.childNodes.length - 1; i >= 0; i--) {
      const t = lastText(node.childNodes[i]);
      if (t) return t;
    }
    return null;
  };

  const offsetFor = (node: Node, domOff: number): number | null => {
    if (node.nodeType === Node.TEXT_NODE) return textNodeSrcOff(node as Text, domOff);
    if (node.nodeType === Node.ELEMENT_NODE) {
      if (domOff === 0) {
        const t = firstText(node);
        return t ? textNodeSrcOff(t, 0) : null;
      }
      const child = node.childNodes[domOff - 1] ?? node.childNodes[node.childNodes.length - 1];
      if (!child) return null;
      const t = lastText(child);
      if (!t) return null;
      return textNodeSrcOff(t, t.nodeValue?.length ?? 0);
    }
    return null;
  };

  const a = offsetFor(range.startContainer, range.startOffset);
  const b = offsetFor(range.endContainer, range.endOffset);
  if (a === null || b === null) return null;
  return { start: Math.min(a, b), end: Math.max(a, b) };
}

/** Legacy detection: spans with border style that don't have a data-type (old content) */
export function isBracketChipSpan(el: HTMLElement): boolean {
  const dtype = el.getAttribute('data-type');
  if (dtype) return dtype === 'bracket';
  const st = el.getAttribute('style') || '';
  return el.tagName === 'SPAN' && st.includes('border') && st.includes('1px');
}

export function serializeInlineContent(el: HTMLElement): string {
  let s = '';
  for (const child of Array.from(el.childNodes)) {
    if (child.nodeType === Node.TEXT_NODE) {
      s += child.textContent ?? '';
      continue;
    }
    if (child.nodeType !== Node.ELEMENT_NODE) continue;
    const node = child as HTMLElement;
    const dtype = node.getAttribute('data-type');

    if (node.tagName === 'STRONG') {
      s += '**' + serializeInlineContent(node) + '**';
      continue;
    }
    if (node.tagName === 'EM') {
      s += '*' + serializeInlineContent(node) + '*';
      continue;
    }
    if (node.tagName === 'MARK') {
      s += '==' + (node.textContent ?? '') + '==';
      continue;
    }
    if (node.tagName === 'CODE') {
      s += '`' + (node.textContent ?? '') + '`';
      continue;
    }
    if (node.tagName === 'SPAN') {
      if (dtype === 'gap') {
        s += '{' + serializeInlineContent(node) + '}';
      } else if (dtype === 'abbr') {
        const exp = node.getAttribute('data-expansion') ?? '';
        s += '(' + serializeInlineContent(node) + ')[' + exp + ']';
      } else if (isBracketChipSpan(node)) {
        s += '[' + (node.textContent ?? '') + ']';
      } else {
        s += node.textContent ?? '';
      }
      continue;
    }
    if (node.tagName === 'BR') {
      s += '\n';
      continue;
    }
    s += node.textContent ?? '';
  }
  return s;
}

function serializeBulletLine(el: HTMLElement): string {
  const children = Array.from(el.children).filter((c) => c.tagName === 'SPAN') as HTMLElement[];
  let s = '';
  for (let i = 0; i < children.length; i++) {
    const c = children[i];
    const dm = c.getAttribute('data-marker');
    if (dm) {
      s += dm;
      const next = children[i + 1];
      if (next && /^\s+$/.test(next.textContent ?? '')) {
        s += next.textContent ?? '';
        i++;
      } else {
        s += ' ';
      }
      continue;
    }
    const t = c.textContent ?? '';
    if (t === '•') {
      s += '*';
      continue;
    }
    const style = c.getAttribute('style') || '';
    if (style.includes('flex') && (style.includes('min-width: 0') || style.includes('flex: 1'))) {
      s += serializeInlineContent(c);
    } else {
      s += t;
    }
  }
  return s;
}

function serializeLineDiv(div: HTMLElement): string {
  const flexBullet = Array.from(div.children).find(
    (c) => c.tagName === 'SPAN' && (c as HTMLElement).style.display === 'flex'
  ) as HTMLElement | undefined;
  if (flexBullet) {
    return serializeBulletLine(flexBullet);
  }
  return serializeInlineContent(div);
}

function serializeExpandedRoot(inner: HTMLElement): string {
  let out = '';
  for (const child of Array.from(inner.children)) {
    if (child.tagName === 'SPAN' && child.textContent === '\n') {
      out += '\n';
      continue;
    }
    if (child.tagName === 'DIV') {
      const blockType = (child as HTMLElement).getAttribute('data-block-type');
      if (blockType === 'h1') out += '# ' + serializeLineDiv(child as HTMLElement);
      else if (blockType === 'h2') out += '## ' + serializeLineDiv(child as HTMLElement);
      else out += serializeLineDiv(child as HTMLElement);
      continue;
    }
    if (child.tagName === 'BR') {
      out += '\n';
    }
  }
  return out;
}

function serializeFirstLineBlock(lineDiv: HTMLElement): string {
  const blockType = lineDiv.getAttribute('data-block-type');
  const prefix = blockType === 'h1' ? '# ' : blockType === 'h2' ? '## ' : '';
  const flexBullet = lineDiv.querySelector(':scope > span[style*="display: flex"]') as HTMLElement | null;
  if (flexBullet) return prefix + serializeBulletLine(flexBullet);
  return prefix + serializeInlineContent(lineDiv);
}

/** Serialize WYSIWYG DOM (from renderContextPreviewHtml / browser edits) back to source markup */
export function serializeWysiwygDomToSource(root: HTMLElement): string {
  const trimmed = root.textContent?.replace(/\u00a0/g, ' ') ?? '';
  if (!trimmed.trim()) return '';

  const first = root.firstElementChild as HTMLElement | null;
  const st = first?.getAttribute('style') || '';

  if (!first || first.tagName === 'BR') {
    return serializeInlineContent(root);
  }

  if (st.includes('nowrap') || st.includes('text-overflow')) {
    return serializeFirstLineBlock(first);
  }

  if (st.includes('pre-wrap') || st.includes('white-space')) {
    return serializeExpandedRoot(first);
  }

  return serializeInlineContent(root);
}
