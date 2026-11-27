// @vitest-environment jsdom

import 'fake-indexeddb/auto';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../src/App';
import { getReaderShortcut } from '../src/utils/shortcuts';

function key(key: string, modifiers: KeyboardEventInit = {}, target: EventTarget = document) {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...modifiers });
  target.dispatchEvent(event);
  return getReaderShortcut(event);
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
    ['0', 'reset-zoom'], ['g', 'gloss'], ['?', 'shortcuts'], ['Escape', 'escape'],
  ])('maps %s to %s', (pressed, command) => {
    expect(key(pressed)).toEqual({ command });
  });

  it('supports shifted question and plus, Ctrl/Command chords, and only repeats navigation and zoom actions', () => {
    expect(key('/', { shiftKey: true })).toEqual({ command: 'shortcuts' });
    expect(key('+', { shiftKey: true, repeat: true })).toEqual({ command: 'zoom-in' });
    expect(key('o', { ctrlKey: true })).toEqual({ command: 'open' });
    expect(key('f', { metaKey: true })).toEqual({ command: 'search' });
    expect(key(']', { repeat: true })).toEqual({ command: 'next' });
    for (const toggle of ['g', '?', '1']) expect(key(toggle, { repeat: true })).toBeUndefined();
    expect(key('g', { ctrlKey: true })).toBeUndefined();
    expect(key('f', { ctrlKey: true, shiftKey: true })).toBeUndefined();
    expect(key(']', { altKey: true })).toBeUndefined();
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
      expect(key('o', { ctrlKey: true }, field)).toBeUndefined();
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
