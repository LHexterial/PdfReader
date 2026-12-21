import { annotationColorOptions } from '../core/pdf/annotationStyles';
import type { AnnotationColor } from '../types';

export const shortcutsDialogId = 'reader-shortcuts';
export const documentSearchSelector = '#reader-search-query, #focus-search-query';

/** Phase 28 R9, R10 · keys that run a registry command; `core/commands/catalogue.ts` maps them. */
export const commandKeys = [
  'select-grow', 'select-shrink', 'toggle-second-pass', 'placeholder-toggle', 'placeholder-next', 'placeholder-previous',
] as const;
export type CommandKey = typeof commandKeys[number];

type Command = 'open' | 'search' | 'previous' | 'next' | 'zoom-in' | 'zoom-out'
  | 'reset-zoom' | 'fit-width' | 'fit-page' | 'toggle-focus-mode' | 'gloss' | 'bookmark'
  | 'history-back' | 'history-forward' | 'escape' | 'shortcuts' | 'undo' | 'redo'
  | 'focus-page-input' | 'rotate-cw' | 'toggle-left-sidebar' | 'toggle-right-inspector'
  | 'prev-tab' | 'next-tab' | 'window-prefix' | 'split-vertical' | 'split-horizontal'
  | 'window-left' | 'window-down' | 'window-up' | 'window-right' | 'window-next' | 'window-prev'
  | 'window-close' | 'window-only' | 'window-equalize' | 'margin-note-or-toggle' | 'next-margin-note' | 'previous-margin-note' | 'toggle-skim'
  | 'toggle-lamp' | 'toggle-ruler'
  | 'toggle-auto-scroll' | 'auto-scroll-space' | 'fit-column' | 'command-palette' | 'desk-search'
  | 'know-word' | 'save-word' | CommandKey;

export type ReaderShortcut =
  | { command: Command }
  | { command: 'highlight'; color: AnnotationColor }
  | { command: 'switch-tab'; index: number };

export function isWindowChordModifier(key: string) {
  return key === 'Shift' || key === 'Control' || key === 'Alt' || key === 'Meta';
}

export function isEditable(target: EventTarget | null) {
  if (!(target instanceof Element)) return false;
  if (target.closest('input, textarea, select')) return true;
  const editor = target.closest(
    '[contenteditable=""], [contenteditable="true" i], [contenteditable="plaintext-only" i], [contenteditable="false" i]',
  );
  return editor !== null && !editor.matches('[contenteditable="false" i]');
}

/** R9 · Alt + Shift + → / ← act on a selection in the page text, and nowhere else. */
function selectionInTextLayer() {
  const selection = getSelection();
  const inLayer = (node?: Node | null) => node?.parentElement?.closest('.textLayer');
  return !selection?.isCollapsed && inLayer(selection?.anchorNode) && inLayer(selection?.focusNode);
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
  const { shiftKey, repeat, code } = event;
  const key = event.key === '/' && shiftKey ? '?' : event.key.toLowerCase();
  const modifier = event.ctrlKey || event.metaKey;
  const search = modifier && key === 'f' && !event.altKey && !shiftKey && !repeat;
  // Ctrl / ⌘ + K opens the command palette from anywhere, text fields included (Phase 16 §2.8).
  const palette = modifier && key === 'k' && !event.altKey && !shiftKey && !repeat;
  if (palette && !dialog) return { command: 'command-palette' };
  const deskSearch = modifier && key === 'f' && !event.altKey && event.shiftKey && !event.repeat;
  if (deskSearch && !dialog) return { command: 'desk-search' };
  if (isEditable(target) || isEditable(document.activeElement)) {
    const editor = target instanceof Element ? target : document.activeElement;
    const annotationUndo = editor?.matches('.annotation-popover textarea') && modifier && (key === 'z' || key === 'y');
    const searchAgain = search && (editor?.matches(documentSearchSelector)
      || document.activeElement?.matches(documentSearchSelector));
    if (!annotationUndo && !searchAgain) return;
  }

  if (event.altKey) {
    if (dialog || modifier || repeat) return;
    // R9 · Alt + Shift + → / ← grow and shrink a selection in the page text; anywhere else Shift ends here.
    if (shiftKey) {
      const grow = event.key === 'ArrowRight';
      return !windowPrefix && (grow || event.key === 'ArrowLeft') && selectionInTextLayer()
        ? { command: grow ? 'select-grow' : 'select-shrink' } : undefined;
    }
    if (key === 'w' || code === 'KeyW') return { command: windowPrefix ? 'window-next' : 'window-prefix' };
    if (windowPrefix) return;
    if (key === 'arrowdown') return { command: 'next-margin-note' };
    if (key === 'arrowup') return { command: 'previous-margin-note' };
    if (event.key === 'ArrowLeft') return { command: 'history-back' };
    if (event.key === 'ArrowRight') return { command: 'history-forward' };
    if (event.key === '[' || code === 'BracketLeft') return { command: 'prev-tab' };
    if (event.key === ']' || code === 'BracketRight') return { command: 'next-tab' };
    if (/^[1-9]$/.test(event.key)) return { command: 'switch-tab', index: Number(event.key) - 1 };
    return;
  }

  if (windowPrefix) {
    if (dialog || modifier || repeat) return;
    if (key === 'w') return { command: shiftKey ? 'window-prev' : 'window-next' };
    if (code === 'Equal' || (key === '=' && !shiftKey)) return { command: 'window-equalize' };
    if (shiftKey) return;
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

  if (!modifier && key === '?' && !repeat
    && (!dialog || dialog.id === shortcutsDialogId)) return { command: 'shortcuts' };
  if (dialog) return;
  if (search) return { command: 'search' };
  if (modifier && shiftKey && !repeat
    && (event.key === '\\' || event.key === '|' || code === 'Backslash')) {
    return { command: 'toggle-right-inspector' };
  }
  if (key === '+' || ((!shiftKey || modifier) && (key === '=' || code === 'NumpadAdd'))) {
    return { command: 'zoom-in' };
  }
  if ((!shiftKey && (key === '-' || code === 'NumpadSubtract')) || (modifier && key === '_')) {
    return { command: 'zoom-out' };
  }
  if (!shiftKey && (!modifier || !repeat) && (key === '0' || code === 'Numpad0')) {
    return { command: 'reset-zoom' };
  }
  if (modifier) {
    if (repeat) return;
    if (key === 'z') return { command: shiftKey ? 'redo' : 'undo' };
    if (shiftKey) return;
    if (key === 'y' && event.ctrlKey && !event.metaKey) return { command: 'redo' };
    if (key === 'o') return { command: 'open' };
    if (key === 'g') return { command: 'focus-page-input' };
    if (key === '\\') return { command: 'toggle-left-sidebar' };
    return;
  }
  // R10 · the key beside Enter by position: Shift + ' types a different character on every layout.
  if (code === 'Quote') return repeat ? undefined : { command: shiftKey ? 'placeholder-previous' : 'placeholder-next' };
  if (shiftKey) {
    if (repeat) return;
    if (key === 's') return { command: 'toggle-skim' };
    if (key === 'h') return { command: 'toggle-second-pass' };
    if (key === 'f') return { command: 'toggle-focus-mode' };
    if (key === 'l') return { command: 'toggle-ruler' };
    if (key === 'a') return { command: 'toggle-auto-scroll' };
    if (key === 'w') return { command: 'fit-column' };
    return;
  }
  // Space pauses / resumes auto-scroll; the handler lets it through to the browser when auto-scroll is off.
  if (key === ' ') {
    const control = target instanceof Element ? target.closest('button, a[href], summary, [role="button"], [role="slider"], label') : null;
    return repeat || control ? undefined : { command: 'auto-scroll-space' };
  }
  switch (key) {
    case '[': return { command: 'previous' };
    case ']': return { command: 'next' };
    case 'w': return repeat ? undefined : { command: 'fit-width' };
    case 'f': return repeat ? undefined : { command: 'fit-page' };
    case 'g': return repeat ? undefined : { command: 'gloss' };
    case 'b': return repeat ? undefined : { command: 'bookmark' };
    case 'r': return repeat ? undefined : { command: 'rotate-cw' };
    case 'n': return repeat ? undefined : { command: 'margin-note-or-toggle' };
    case 'l': return repeat ? undefined : { command: 'toggle-lamp' };
    case 'm': return repeat ? undefined : { command: 'placeholder-toggle' };
    case 'k': {
      const open = lookupWordOpen || Boolean(typeof document !== 'undefined' && document.querySelector('.selection-popover .vocab-lookup-footer'));
      return !repeat && open ? { command: 'know-word' } : undefined;
    }
    case 's': {
      const open = lookupWordOpen || Boolean(typeof document !== 'undefined' && document.querySelector('.selection-popover .vocab-lookup-footer'));
      return !repeat && open ? { command: 'save-word' } : undefined;
    }
  }
  if (!repeat && /^[1-5]$/.test(key)) {
    return { command: 'highlight', color: annotationColorOptions[Number(key) - 1] };
  }
}
