import { useEffect, useRef } from 'react';
import type { RefObject } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { peekPageLayout } from '../../core/pdf/paragraphCache';
import { cleanCopiedText } from '../../core/text/cleanCopy';
import { annotateCopyLines, collectCopyLines } from '../../utils/copyLines';

/** Clipboard text for a copy of the current selection, or undefined when clean copy should not take over. */
export function cleanSelectionCopy(selection: Selection | null, root: Element, doc?: PDFDocumentProxy, docInstance = 0) {
  if (!selection?.rangeCount || selection.isCollapsed) return;
  const range = selection.getRangeAt(0);
  if (!root.contains(range.startContainer) || !root.contains(range.endContainer)) return;
  const lines = collectCopyLines(range);
  if (!lines?.length) return;
  const cleaned = cleanCopiedText(annotateCopyLines(lines, (page) => doc && peekPageLayout(doc, docInstance, page)));
  return cleaned.text ? cleaned : undefined;
}

function isEditor(target: EventTarget | null) {
  const element = target instanceof Element ? target : target instanceof Node ? target.parentElement : null;
  return Boolean(element?.closest('input, textarea, select') || (element instanceof HTMLElement && element.isContentEditable));
}

/**
 * Phase 15 · while enabled, a copy whose selection starts and ends in this reader's PDF text layers puts clean text
 * on the clipboard: joined lines, rejoined words, paragraphs, no page furniture. Every other copy is untouched.
 */
export function useCleanCopy({ root, doc, docInstance, enabled }: {
  root: RefObject<HTMLElement | null>;
  doc: PDFDocumentProxy;
  docInstance: number;
  enabled: boolean;
}) {
  const source = useRef({ doc, docInstance });
  source.current = { doc, docInstance };
  useEffect(() => {
    if (!enabled) return;
    // The copy event fires on the element holding the selection; listening on the document also catches a
    // selection whose focus ended outside the reader.
    const onCopy = (event: ClipboardEvent) => {
      const node = root.current;
      if (event.defaultPrevented || !node || !event.clipboardData || node.closest('[hidden]')) return;
      const target = event.target;
      if (isEditor(target) || isEditor(document.activeElement)) return;
      if (target instanceof Node && !node.contains(target)
        && target !== document && target !== document.body && target !== document.documentElement) return;
      const cleaned = cleanSelectionCopy(window.getSelection(), node, source.current.doc, source.current.docInstance);
      if (!cleaned) return;
      event.clipboardData.setData('text/plain', cleaned.text);
      event.clipboardData.setData('text/html', cleaned.html);
      event.preventDefault();
    };
    document.addEventListener('copy', onCopy);
    return () => document.removeEventListener('copy', onCopy);
  }, [enabled, root]);
}
