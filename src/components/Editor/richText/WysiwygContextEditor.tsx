import { useLayoutEffect, useRef } from 'react';
import { renderContextPreviewHtml } from '../contextMarkupHtml';
import { serializeWysiwygDomToSource } from './markupSerializer';

export interface WysiwygContextEditorProps {
  value: string;
  path: string;
  collapsed: boolean;
  keyPrefix: string;
  placeholder: string;
  itemId: string;
  minHeightExpanded: string;
  minHeightCollapsed: string;
  onValueChange: (path: string, next: string) => void;
  onWysiwygKeyDown: (e: React.KeyboardEvent<HTMLDivElement>, path: string) => void;
  setPreviewRef: (el: HTMLDivElement | null) => void;
  onActivate?: () => void;
  /** Called synchronously after innerHTML is reset, so cursor can be restored. */
  onDidSetInnerHTML?: (el: HTMLDivElement) => void;
}

export function WysiwygContextEditor({
  value,
  path,
  collapsed,
  keyPrefix,
  placeholder,
  itemId,
  minHeightExpanded,
  minHeightCollapsed,
  onValueChange,
  onWysiwygKeyDown,
  setPreviewRef,
  onActivate,
  onDidSetInnerHTML,
}: WysiwygContextEditorProps) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const lastEmittedRef = useRef<string | null>(null);
  const prevItemIdRef = useRef(itemId);
  const onDidSetInnerHTMLRef = useRef(onDidSetInnerHTML);
  useLayoutEffect(() => {
    onDidSetInnerHTMLRef.current = onDidSetInnerHTML;
  });

  const prevCollapsedRef = useRef<boolean>(collapsed);

  useLayoutEffect(() => {
    if (itemId !== prevItemIdRef.current) {
      prevItemIdRef.current = itemId;
      lastEmittedRef.current = null;
    }
  }, [itemId]);

  useLayoutEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const normalized = (value || '').replace(/\\n/g, '\n');
    const collapsedChanged = collapsed !== prevCollapsedRef.current;
    prevCollapsedRef.current = collapsed;
    if (normalized !== lastEmittedRef.current || collapsedChanged) {
      lastEmittedRef.current = normalized;
      const html = renderContextPreviewHtml(normalized, collapsed);
      el.innerHTML = html || `<br />`;
      if (!normalized.length) {
        el.setAttribute('data-placeholder', placeholder);
      } else {
        el.removeAttribute('data-placeholder');
      }
      onDidSetInnerHTMLRef.current?.(el);
    }
  }, [value, collapsed, keyPrefix, placeholder, itemId]);

  const handleInput = () => {
    if (collapsed) return;
    const el = rootRef.current;
    if (!el) return;
    el.removeAttribute('data-placeholder');
    const next = serializeWysiwygDomToSource(el);
    if (next === '') {
      el.innerHTML = '<br />';
      el.setAttribute('data-placeholder', placeholder);
      if (lastEmittedRef.current !== '') {
        lastEmittedRef.current = '';
        onValueChange(path, '');
      }
      return;
    }
    if (next !== lastEmittedRef.current) {
      lastEmittedRef.current = next;
      onValueChange(path, next);
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    if (collapsed) return;
    e.preventDefault();
    const plain = e.clipboardData.getData('text/plain');
    if (!plain) return;
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return;
    const range = sel.getRangeAt(0);
    range.deleteContents();
    const textNode = document.createTextNode(plain);
    range.insertNode(textNode);
    range.setStartAfter(textNode);
    range.collapse(true);
    sel.removeAllRanges();
    sel.addRange(range);
    handleInput();
  };

  const setRef = (el: HTMLDivElement | null) => {
    rootRef.current = el;
    setPreviewRef(el);
  };

  return (
    <div
      ref={setRef}
      contentEditable={!collapsed}
      suppressContentEditableWarning
      spellCheck={false}
      className="editor-form-textarea editor-context-wysiwyg-root"
      onInput={handleInput}
      onPaste={handlePaste}
      onKeyDown={(e) => {
        if (collapsed) return;
        onWysiwygKeyDown(e, path);
      }}
      onFocus={() => onActivate?.()}
      onMouseUp={() => onActivate?.()}
      title={collapsed ? 'Zum Bearbeiten im WYSIWYG zuerst auf „Ausgeklappt“ umschalten' : undefined}
      data-path={path}
      style={{
        flex: 1,
        minHeight: collapsed ? minHeightCollapsed : minHeightExpanded,
        maxHeight: collapsed ? minHeightCollapsed : 'none',
        padding: '0.6rem 0.75rem',
        lineHeight: 1.45,
        overflow: collapsed ? 'hidden' : 'auto',
        overflowWrap: 'anywhere',
        cursor: collapsed ? 'default' : 'text',
        outline: 'none',
      }}
    />
  );
}
