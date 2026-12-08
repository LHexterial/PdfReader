// @vitest-environment jsdom

import 'fake-indexeddb/auto';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../src/App';
import { getReaderShortcut } from '../src/utils/shortcuts';

function key(key: string, modifiers: KeyboardEventInit = {}, target: EventTarget = document, windowPrefix = false) {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...modifiers });
  target.dispatchEvent(event);
  return getReaderShortcut(event, windowPrefix);
}

beforeEach(() => {
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  Object.defineProperties(HTMLDialogElement.prototype, {
    showModal: { configurable: true, value(this: HTMLDialogElement) { this.open = true; } },
    close: { configurable: true, value(this: HTMLDialogElement) { this.open = false; } },
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('reader shortcut keys', () => {
  it.each([
    ['[', 'previous'], [']', 'next'], ['+', 'zoom-in'], ['=', 'zoom-in'], ['-', 'zoom-out'],
    ['0', 'reset-zoom'], ['w', 'fit-width'], ['f', 'fit-page'], ['g', 'gloss'], ['r', 'rotate-cw'],
    ['?', 'shortcuts'], ['Escape', 'escape'],
  ])('maps %s to %s', (pressed, command) => {
    expect(key(pressed)).toEqual({ command });
  });

  it.each([{ ctrlKey: true }, { metaKey: true }])('supports modified zoom shortcuts with %j', (modifier) => {
    expect(key('+', { ...modifier, shiftKey: true, repeat: true })).toEqual({ command: 'zoom-in' });
    expect(key('=', { ...modifier, shiftKey: true })).toEqual({ command: 'zoom-in' });
    expect(key('-', { ...modifier, repeat: true })).toEqual({ command: 'zoom-out' });
    expect(key('_', { ...modifier, shiftKey: true, repeat: true })).toEqual({ command: 'zoom-out' });
    expect(key('0', modifier)).toEqual({ command: 'reset-zoom' });
    expect(key('0', { ...modifier, repeat: true })).toBeUndefined();
    expect(key('=', { ...modifier, altKey: true })).toBeUndefined();
  });

  it.each([{ ctrlKey: true }, { metaKey: true }])('supports undo and redo with %j', (modifier) => {
    expect(key('z', modifier)).toEqual({ command: 'undo' });
    expect(key('Z', { ...modifier, shiftKey: true })).toEqual({ command: 'redo' });
    expect(key('z', { ...modifier, repeat: true })).toBeUndefined();
    expect(key('Z', { ...modifier, shiftKey: true, repeat: true })).toBeUndefined();
    expect(key('z', { ...modifier, altKey: true })).toBeUndefined();
  });

  it('supports Ctrl+Y with no other modifiers', () => {
    expect(key('y', { ctrlKey: true })).toEqual({ command: 'redo' });
    expect(key('y', { metaKey: true })).toBeUndefined();
    for (const options of [{ metaKey: true }, { shiftKey: true }, { altKey: true }, { repeat: true }]) {
      expect(key('y', { ctrlKey: true, ...options })).toBeUndefined();
    }
  });

  it.each([{ ctrlKey: true }, { metaKey: true }])('supports page input and sidebar shortcuts with %j', (modifier) => {
    expect(key('g', modifier)).toEqual({ command: 'focus-page-input' });
    expect(key('\\', modifier)).toEqual({ command: 'toggle-left-sidebar' });
    for (const options of [{ shiftKey: true }, { altKey: true }, { repeat: true }]) {
      expect(key('g', { ...modifier, ...options })).toBeUndefined();
    }
    for (const options of [{ altKey: true }, { repeat: true }]) {
      expect(key('\\', { ...modifier, ...options })).toBeUndefined();
    }
  });

  it('only rotates on an unmodified, non-repeated R', () => {
    for (const options of [{ ctrlKey: true }, { metaKey: true }, { shiftKey: true }, { altKey: true }, { repeat: true }]) {
      expect(key('r', options)).toBeUndefined();
    }
  });

  it.each([{}, { ctrlKey: true }, { metaKey: true }])('supports numeric keypad zoom with %j', (modifier) => {
    expect(key('Add', { ...modifier, code: 'NumpadAdd', repeat: true })).toEqual({ command: 'zoom-in' });
    expect(key('Subtract', { ...modifier, code: 'NumpadSubtract', repeat: true })).toEqual({ command: 'zoom-out' });
    expect(key('Insert', { ...modifier, code: 'Numpad0' })).toEqual({ command: 'reset-zoom' });
  });

  it('toggles focus with Shift+F and ignores repeated view shortcuts', () => {
    expect(key('F', { shiftKey: true })).toEqual({ command: 'toggle-focus-mode' });
    expect(key('F', { shiftKey: true, repeat: true })).toBeUndefined();
    expect(key('F', { shiftKey: true, metaKey: true })).toBeUndefined();
    expect(key('F', { shiftKey: true, altKey: true })).toBeUndefined();
    expect(key('f', { repeat: true })).toBeUndefined();
    expect(key('w', { repeat: true })).toBeUndefined();
  });

  it('toggles auto-scroll with Shift+A and offers Space to pause it, except on buttons or while repeating', () => {
    expect(key('A', { shiftKey: true })).toEqual({ command: 'toggle-auto-scroll' });
    expect(key('A', { shiftKey: true, repeat: true })).toBeUndefined();
    expect(key('A', { shiftKey: true, metaKey: true })).toBeUndefined();
    expect(key('a')).not.toEqual({ command: 'toggle-auto-scroll' });
    expect(key(' ')).toEqual({ command: 'auto-scroll-space' });
    expect(key(' ', { repeat: true })).toBeUndefined();
    expect(key(' ', { ctrlKey: true })).toBeUndefined();
    const button = document.body.appendChild(document.createElement('button'));
    const event = new KeyboardEvent('keydown', { key: ' ', bubbles: true });
    button.dispatchEvent(event);
    expect(getReaderShortcut(event)).toBeUndefined();
    button.remove();
  });

  it('supports shifted question and plus, Ctrl/Command chords, and only repeats navigation and zoom actions', () => {
    expect(key('/', { shiftKey: true })).toEqual({ command: 'shortcuts' });
    expect(key('+', { shiftKey: true, repeat: true })).toEqual({ command: 'zoom-in' });
    expect(key('o', { ctrlKey: true })).toEqual({ command: 'open' });
    expect(key('f', { metaKey: true })).toEqual({ command: 'search' });
    expect(key(']', { repeat: true })).toEqual({ command: 'next' });
    for (const toggle of ['g', '?', '1']) expect(key(toggle, { repeat: true })).toBeUndefined();
    expect(key('g', { ctrlKey: true })).toEqual({ command: 'focus-page-input' });
    expect(key('j', { ctrlKey: true })).toBeUndefined();
    expect(key('f', { ctrlKey: true, shiftKey: true })).toBeUndefined();
    expect(key(']', { altKey: true })).toEqual({ command: 'next-tab' });
    expect(key('[', { isComposing: true })).toBeUndefined();
    expect(key('ArrowLeft', { shiftKey: true })).toBeUndefined();
    document.addEventListener('keydown', (event) => event.preventDefault(), { once: true });
    expect(key('g')).toBeUndefined();
  });

  it('maps number keys to the five highlight colors', () => {
    ['amber', 'mint', 'sky', 'rose', 'violet'].forEach((color, index) => {
      expect(key(String(index + 1))).toEqual({ command: 'highlight', color });
    });
  });

  it('leaves inputs, selects, and editable descendants alone while allowing Escape', () => {
    const { container } = render(<>
      <input /><textarea /><select />
      <div contentEditable="plaintext-only"><span>Editor</span><span contentEditable={false}>Read only</span></div>
    </>);
    for (const field of container.querySelectorAll('input, textarea, select, [contenteditable] > span:first-child')) {
      expect(key('g', {}, field)).toBeUndefined();
      expect(key('r', {}, field)).toBeUndefined();
      expect(key('o', { ctrlKey: true }, field)).toBeUndefined();
      expect(key('z', { ctrlKey: true }, field)).toBeUndefined();
      expect(key('Z', { metaKey: true, shiftKey: true }, field)).toBeUndefined();
      expect(key('y', { ctrlKey: true }, field)).toBeUndefined();
      expect(key('Escape', {}, field)).toEqual({ command: 'escape' });
    }
    expect(key('g', {}, screen.getByText('Read only'))).toEqual({ command: 'gloss' });
  });

  it('leaves an open native dialog in charge of its keys and cancellation', () => {
    render(<dialog open aria-label="Other dialog"><button>Continue</button></dialog>);
    const target = screen.getByRole('button', { name: 'Continue' });
    for (const pressed of ['?', ']', 'g', '1', 'Escape']) expect(key(pressed, {}, target)).toBeUndefined();
    expect(key('o', { metaKey: true }, target)).toBeUndefined();
  });
});

describe('Alt+W window chords', () => {
  const secondKey = (pressed: string, modifiers?: KeyboardEventInit) => key(pressed, modifiers, document, true);

  it.each([
    ['v', 'split-vertical'], ['s', 'split-horizontal'],
    ['h', 'window-left'], ['j', 'window-down'], ['k', 'window-up'], ['l', 'window-right'],
    ['ArrowLeft', 'window-left'], ['ArrowDown', 'window-down'], ['ArrowUp', 'window-up'], ['ArrowRight', 'window-right'],
    ['w', 'window-next'], ['c', 'window-close'], ['q', 'window-close'], ['o', 'window-only'], ['=', 'window-equalize'],
  ])('maps %s to %s', (pressed, command) => {
    expect(secondKey(pressed)).toEqual({ command });
  });

  it('keeps L and Shift+L for the lamp and ruler without colliding with Alt+W, L', () => {
    expect(key('l')).toEqual({ command: 'toggle-lamp' });
    expect(key('L', { shiftKey: true })).toEqual({ command: 'toggle-ruler' });
    for (const modifiers of [{ repeat: true }, { ctrlKey: true }, { metaKey: true }, { altKey: true }]) {
      expect(key('l', modifiers)).toBeUndefined();
    }
    expect(key('L', { shiftKey: true, repeat: true })).toBeUndefined();
    expect(key('w', { altKey: true })).toEqual({ command: 'window-prefix' });
    expect(secondKey('l')).toEqual({ command: 'window-right' });
    expect(secondKey('L', { shiftKey: true })).toBeUndefined();
  });

  it('cycles in both directions, including on a second Alt+W press', () => {
    expect(key('w', { altKey: true })).toEqual({ command: 'window-prefix' });
    expect(secondKey('w', { altKey: true })).toEqual({ command: 'window-next' });
    expect(secondKey('∑', { altKey: true, code: 'KeyW' })).toEqual({ command: 'window-next' });
    expect(secondKey('Shift', { shiftKey: true })).toBeUndefined();
    expect(secondKey('W', { shiftKey: true })).toEqual({ command: 'window-prev' });
  });

  it('resolves W and Equal before the ordinary fit and zoom shortcuts', () => {
    expect(key('w')).toEqual({ command: 'fit-width' });
    expect(secondKey('w')).toEqual({ command: 'window-next' });
    expect(key('=')).toEqual({ command: 'zoom-in' });
    expect(secondKey('=')).toEqual({ command: 'window-equalize' });
    expect(secondKey('+', { shiftKey: true, code: 'Equal' })).toEqual({ command: 'window-equalize' });
    expect(secondKey('+', { shiftKey: true, code: 'NumpadAdd' })).toBeUndefined();
  });

  it('ignores standalone modifiers, invalid keys, and repeated or modified second keys', () => {
    expect(secondKey('Escape')).toEqual({ command: 'escape' });
    for (const pressed of ['Shift', 'Control', 'Alt', 'Meta', 'x', '?']) expect(secondKey(pressed)).toBeUndefined();
    for (const modifiers of [{ shiftKey: true }, { ctrlKey: true }, { metaKey: true }, { altKey: true }, { repeat: true }]) {
      expect(secondKey('v', modifiers)).toBeUndefined();
    }
    expect(secondKey('w', { altKey: true, repeat: true })).toBeUndefined();
    render(<dialog open aria-label="Other dialog" />);
    expect(secondKey('v')).toBeUndefined();
    expect(secondKey('w', { altKey: true })).toBeUndefined();
  });
});

describe('Keyboard shortcuts dialog', () => {
  it('opens from the top bar, lists the shortcuts and colors, and closes via button, question mark, or native cancel', async () => {
    render(<App />);
    const trigger = screen.getByRole('button', { name: 'Keyboard shortcuts' });
    expect(trigger).toHaveAttribute('aria-haspopup', 'dialog');
    fireEvent.click(trigger);
    const findModal = () => screen.findByRole('dialog', { name: 'Keyboard shortcuts' });
    const modal = await findModal();
    let dialog = within(modal);
    expect(dialog.getByRole('heading', { name: 'Navigation & view' })).toBeVisible();
    expect(dialog.getByRole('heading', { name: 'Translation & vocabulary' })).toBeVisible();
    expect(dialog.getByRole('heading', { name: 'Annotations' })).toBeVisible();
    expect(Array.from(modal.querySelectorAll('kbd'), (node) => node.textContent)).toContain('?');
    const keysFor = (label: string) => Array.from(dialog.getByText(label).parentElement!.querySelectorAll('kbd'),
      (node) => node.textContent);
    expect(keysFor('Zoom in / out')).toEqual(['Ctrl / ⌘', '+ / −', '+ / −']);
    expect(keysFor('Reset zoom to 100%')).toEqual(['Ctrl / ⌘', '0', '0']);
    expect(keysFor('Fit width')).toEqual(['W']);
    expect(keysFor('Fit page')).toEqual(['F']);
    expect(keysFor('Rotate clockwise')).toEqual(['R']);
    expect(keysFor('Focus the page number input')).toEqual(['Ctrl / ⌘', 'G']);
    expect(keysFor('Toggle left navigation')).toEqual(['Ctrl / ⌘', '\\']);
    expect(keysFor('Previous match from the search box')).toEqual(['Shift', 'Enter']);
    expect(keysFor('Return focus to the PDF from search')).toEqual(['Esc']);
    expect(keysFor('Toggle focus reading mode')).toEqual(['Shift', 'F']);
    expect(keysFor('Toggle auto-scroll')).toEqual(['Shift', 'A']);
    expect(keysFor('Pause or resume auto-scroll')).toHaveLength(1);
    expect(keysFor('Undo')).toEqual(['Ctrl / ⌘', 'Z']);
    expect(keysFor('Redo')).toEqual(['Ctrl / ⌘', 'Shift', 'Z']);
    expect(dialog.getByRole('list', { name: 'Highlight colors by key' })).toHaveTextContent(/1 Amber.*5 Violet/);
    fireEvent.click(dialog.getByRole('button', { name: 'Close keyboard shortcuts' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    fireEvent.keyDown(document, { key: '?', shiftKey: true });
    dialog = within(await findModal());
    fireEvent.keyDown(dialog.getByRole('button', { name: 'Close keyboard shortcuts' }), { key: '?' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    fireEvent.keyDown(document, { key: '/', shiftKey: true });
    fireEvent(await findModal(), new Event('cancel', { cancelable: true }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
