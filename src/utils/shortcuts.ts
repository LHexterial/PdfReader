import { annotationColorOptions } from '../core/pdf/annotationStyles';
import type { AnnotationColor } from '../types';

export const shortcutsDialogId = 'reader-shortcuts';

type Command = 'open' | 'search' | 'previous' | 'next' | 'zoom-in' | 'zoom-out'
  | 'reset-zoom' | 'gloss' | 'escape' | 'shortcuts';

export type ReaderShortcut = { command: Command } | { command: 'highlight'; color: AnnotationColor };

function isEditable(target: EventTarget | null) {
  if (!(target instanceof Element)) return false;
  if (target.closest('input, textarea, select')) return true;
  const editor = target.closest(
    '[contenteditable=""], [contenteditable="true" i], [contenteditable="plaintext-only" i], [contenteditable="false" i]',
  );
  return editor !== null && !editor.matches('[contenteditable="false" i]');
}

export function getReaderShortcut(event: KeyboardEvent): ReaderShortcut | undefined {
  if (event.defaultPrevented || event.isComposing || event.keyCode === 229) return;
  const dialog = Array.from(document.querySelectorAll('dialog[open]')).at(-1);
  if (event.key === 'Escape') {
    // An open dialog handles Escape through its native cancel event.
    if (!dialog) return { command: 'escape' };
    return;
  }
  if (event.altKey || isEditable(event.composedPath()[0] ?? event.target) || isEditable(document.activeElement)) return;
  const key = event.key === '/' && event.shiftKey ? '?' : event.key.toLowerCase();
  if (!event.ctrlKey && !event.metaKey && key === '?' && !event.repeat
    && (!dialog || dialog.id === shortcutsDialogId)) return { command: 'shortcuts' };
  if (dialog) return;
  if (event.ctrlKey || event.metaKey) {
    if (event.shiftKey || event.repeat) return;
    if (key === 'o') return { command: 'open' };
    if (key === 'f') return { command: 'search' };
    return;
  }
  if (key === '+') return { command: 'zoom-in' };
  if (event.shiftKey) return;
  switch (key) {
    case '[': return { command: 'previous' };
    case ']': return { command: 'next' };
    case '=': return { command: 'zoom-in' };
    case '-': return { command: 'zoom-out' };
    case '0': return { command: 'reset-zoom' };
    case 'g': return event.repeat ? undefined : { command: 'gloss' };
  }
  if (!event.repeat && /^[1-5]$/.test(key)) {
    return { command: 'highlight', color: annotationColorOptions[Number(key) - 1] };
  }
}
