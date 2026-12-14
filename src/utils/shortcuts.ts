import { annotationColorOptions } from '../core/pdf/annotationStyles';
import type { AnnotationColor } from '../types';

export const shortcutsDialogId = 'reader-shortcuts';

type Command = 'open' | 'search' | 'previous' | 'next' | 'zoom-in' | 'zoom-out'
  | 'reset-zoom' | 'fit-width' | 'fit-page' | 'toggle-focus-mode' | 'gloss' | 'bookmark'
  | 'history-back' | 'history-forward' | 'escape' | 'shortcuts' | 'undo' | 'redo'
  | 'focus-page-input' | 'rotate-cw' | 'toggle-left-sidebar' | 'toggle-right-inspector'
  | 'prev-tab' | 'next-tab' | 'window-prefix' | 'split-vertical' | 'split-horizontal'
  | 'window-left' | 'window-down' | 'window-up' | 'window-right' | 'window-next' | 'window-prev'
  | 'window-close' | 'window-only' | 'window-equalize' | 'toggle-lamp' | 'toggle-ruler'
  | 'toggle-auto-scroll' | 'auto-scroll-space' | 'fit-column' | 'command-palette'
  | 'know-word' | 'save-word';

export type ReaderShortcut =
  | { command: Command }
  | { command: 'highlight'; color: AnnotationColor }
  | { command: 'switch-tab'; index: number };

export function isWindowChordModifier(key: string) {
  return key === 'Shift' || key === 'Control' || key === 'Alt' || key === 'Meta';
}

function isEditable(target: EventTarget | null) {
  if (!(target instanceof Element)) return false;
  if (target.closest('input, textarea, select')) return true;
  const editor = target.closest(
    '[contenteditable=""], [contenteditable="true" i], [contenteditable="plaintext-only" i], [contenteditable="false" i]',
  );
  return editor !== null && !editor.matches('[contenteditable="false" i]');
}

export function getReaderShortcut(event: KeyboardEvent, windowPrefix = false, lookupWordOpen = false): ReaderShortcut | undefined {
  if (event.defaultPrevented || event.isComposing || event.keyCode === 229) return;
  if (windowPrefix && isWindowChordModifier(event.key)) return;
  const dialog = Array.from(document.querySelectorAll('dialog[open]')).at(-1);
  if (event.key === 'Escape') {
    if (windowPrefix || !dialog) return { command: 'escape' };
    // An open dialog handles Escape through its native cancel event.
    return;
  }
  const target = event.composedPath()[0] ?? event.target;
  const key = event.key === '/' && event.shiftKey ? '?' : event.key.toLowerCase();
  const modifier = event.ctrlKey || event.metaKey;
  const search = modifier && key === 'f' && !event.altKey && !event.shiftKey && !event.repeat;
  // Ctrl / ⌘ + K opens the command palette from anywhere, text fields included (Phase 16 §2.8).
  const palette = modifier && key === 'k' && !event.altKey && !event.shiftKey && !event.repeat;
  if (palette && !dialog) return { command: 'command-palette' };
  if (isEditable(target) || isEditable(document.activeElement)) {
    const editor = target instanceof Element ? target : document.activeElement;
    const annotationUndo = editor?.matches('.annotation-popover textarea') && modifier && (key === 'z' || key === 'y');
    const searchAgain = search && (editor?.matches('#reader-search-query, #focus-search-query')
      || document.activeElement?.matches('#reader-search-query, #focus-search-query'));
    if (!annotationUndo && !searchAgain) return;
  }

  if (event.altKey) {
    if (dialog || event.ctrlKey || event.metaKey || event.shiftKey || event.repeat) return;
    if (key === 'w' || event.code === 'KeyW') return { command: windowPrefix ? 'window-next' : 'window-prefix' };
    if (windowPrefix) return;
    if (event.key === 'ArrowLeft') return { command: 'history-back' };
    if (event.key === 'ArrowRight') return { command: 'history-forward' };
    if (event.key === '[' || event.code === 'BracketLeft') return { command: 'prev-tab' };
    if (event.key === ']' || event.code === 'BracketRight') return { command: 'next-tab' };
    if (/^[1-9]$/.test(event.key)) return { command: 'switch-tab', index: Number(event.key) - 1 };
    return;
  }

  if (windowPrefix) {
    if (dialog || modifier || event.repeat) return;
    if (key === 'w') return { command: event.shiftKey ? 'window-prev' : 'window-next' };
    if (event.code === 'Equal' || (key === '=' && !event.shiftKey)) return { command: 'window-equalize' };
    if (event.shiftKey) return;
    switch (key) {
      case 'v': return { command: 'split-vertical' };
      case 's': return { command: 'split-horizontal' };
      case 'h': case 'arrowleft': return { command: 'window-left' };
      case 'j': case 'arrowdown': return { command: 'window-down' };
      case 'k': case 'arrowup': return { command: 'window-up' };
      case 'l': case 'arrowright': return { command: 'window-right' };
      case 'c': case 'q': return { command: 'window-close' };
      case 'o': return { command: 'window-only' };
      default: return;
    }
  }

  if (!modifier && key === '?' && !event.repeat
    && (!dialog || dialog.id === shortcutsDialogId)) return { command: 'shortcuts' };
  if (dialog) return;
  if (search) return { command: 'search' };
  if (modifier && event.shiftKey && !event.repeat
    && (event.key === '\\' || event.key === '|' || event.code === 'Backslash')) {
    return { command: 'toggle-right-inspector' };
  }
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
    if (key === 'g') return { command: 'focus-page-input' };
    if (key === '\\') return { command: 'toggle-left-sidebar' };
    return;
  }
  if (event.shiftKey) {
    if (event.repeat) return;
    if (key === 'f') return { command: 'toggle-focus-mode' };
    if (key === 'l') return { command: 'toggle-ruler' };
    if (key === 'a') return { command: 'toggle-auto-scroll' };
    if (key === 'w') return { command: 'fit-column' };
    return;
  }
  // Space pauses / resumes auto-scroll; the handler lets it through to the browser when auto-scroll is off.
  if (key === ' ') {
    const control = target instanceof Element ? target.closest('button, a[href], summary, [role="button"], [role="slider"], label') : null;
    return event.repeat || control ? undefined : { command: 'auto-scroll-space' };
  }
  switch (key) {
    case '[': return { command: 'previous' };
    case ']': return { command: 'next' };
    case 'w': return event.repeat ? undefined : { command: 'fit-width' };
    case 'f': return event.repeat ? undefined : { command: 'fit-page' };
    case 'g': return event.repeat ? undefined : { command: 'gloss' };
    case 'b': return event.repeat ? undefined : { command: 'bookmark' };
    case 'r': return event.repeat ? undefined : { command: 'rotate-cw' };
    case 'l': return event.repeat ? undefined : { command: 'toggle-lamp' };
    case 'k': {
      const open = lookupWordOpen || Boolean(typeof document !== 'undefined' && document.querySelector('.selection-popover .vocab-lookup-footer'));
      return !event.repeat && open ? { command: 'know-word' } : undefined;
    }
    case 's': {
      const open = lookupWordOpen || Boolean(typeof document !== 'undefined' && document.querySelector('.selection-popover .vocab-lookup-footer'));
      return !event.repeat && open ? { command: 'save-word' } : undefined;
    }
  }
  if (!event.repeat && /^[1-5]$/.test(key)) {
    return { command: 'highlight', color: annotationColorOptions[Number(key) - 1] };
  }
}
