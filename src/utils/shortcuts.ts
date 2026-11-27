import { annotationColorOptions } from '../core/pdf/annotationStyles';
import type { AnnotationColor } from '../types';

export const shortcutsDialogId = 'reader-shortcuts';

type Command = 'open' | 'search' | 'previous' | 'next' | 'zoom-in' | 'zoom-out'
  | 'reset-zoom' | 'fit-width' | 'fit-page' | 'toggle-focus-mode' | 'gloss' | 'bookmark'
  | 'history-back' | 'history-forward' | 'escape' | 'shortcuts' | 'undo' | 'redo'
  | 'focus-page-input' | 'rotate-cw' | 'toggle-left-sidebar';

export type ReaderShortcut =
  | { command: Command }
  | { command: 'highlight'; color: AnnotationColor }
  | { command: 'switch-tab'; index: number };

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
  const target = event.composedPath()[0] ?? event.target;
  const key = event.key === '/' && event.shiftKey ? '?' : event.key.toLowerCase();
  const modifier = event.ctrlKey || event.metaKey;
  if (isEditable(target) || isEditable(document.activeElement)) {
    const editor = target instanceof Element ? target : document.activeElement;
    if (!editor?.matches('.annotation-popover textarea') || !modifier || (key !== 'z' && key !== 'y')) return;
  }

  if (event.altKey) {
    if (dialog || event.ctrlKey || event.metaKey || event.shiftKey || event.repeat) return;
    if (event.key === 'ArrowLeft') return { command: 'history-back' };
    if (event.key === 'ArrowRight') return { command: 'history-forward' };
    if (/^[1-9]$/.test(event.key)) return { command: 'switch-tab', index: Number(event.key) - 1 };
    return;
  }

  if (!modifier && key === '?' && !event.repeat
    && (!dialog || dialog.id === shortcutsDialogId)) return { command: 'shortcuts' };
  if (dialog) return;
  if (key === '+' || ((!event.shiftKey || modifier) && (key === '=' || event.code === 'NumpadAdd'))) {
    return { command: 'zoom-in' };
  }
  if ((!event.shiftKey && (key === '-' || event.code === 'NumpadSubtract')) || (modifier && key === '_')) {
    return { command: 'zoom-out' };
  }
  if (!event.shiftKey && (!modifier || !event.repeat) && (key === '0' || event.code === 'Numpad0')) {
    return { command: 'reset-zoom' };
  }
  if (modifier) {
    if (event.repeat) return;
    if (key === 'z') return { command: event.shiftKey ? 'redo' : 'undo' };
    if (event.shiftKey) return;
    if (key === 'y' && event.ctrlKey && !event.metaKey) return { command: 'redo' };
    if (key === 'o') return { command: 'open' };
    if (key === 'f') return { command: 'search' };
    if (key === 'g') return { command: 'focus-page-input' };
    if (key === '\\') return { command: 'toggle-left-sidebar' };
    return;
  }
  if (event.shiftKey) return key === 'f' && !event.repeat ? { command: 'toggle-focus-mode' } : undefined;
  switch (key) {
    case '[': return { command: 'previous' };
    case ']': return { command: 'next' };
    case 'w': return event.repeat ? undefined : { command: 'fit-width' };
    case 'f': return event.repeat ? undefined : { command: 'fit-page' };
    case 'g': return event.repeat ? undefined : { command: 'gloss' };
    case 'b': return event.repeat ? undefined : { command: 'bookmark' };
    case 'r': return event.repeat ? undefined : { command: 'rotate-cw' };
  }
  if (!event.repeat && /^[1-5]$/.test(key)) {
    return { command: 'highlight', color: annotationColorOptions[Number(key) - 1] };
  }
}
