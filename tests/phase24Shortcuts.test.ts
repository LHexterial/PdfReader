// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest';
import { getReaderShortcut } from '../src/utils/shortcuts';

afterEach(() => document.body.replaceChildren());

const commands = [
  ['margin-note-or-toggle', { key: 'n' }],
  ['previous-margin-note', { key: 'ArrowUp', altKey: true }],
  ['next-margin-note', { key: 'ArrowDown', altKey: true }],
  ['toggle-skim', { key: 'S', shiftKey: true }],
] as const;

it.each(commands)('maps %s only outside editors, repeats, dialogs and window chords', (command, init) => {
  const event = new KeyboardEvent('keydown', init);
  expect(getReaderShortcut(event)).toEqual({ command });
  expect(getReaderShortcut(event, true)).toBeUndefined();
  for (const extra of [{ repeat: true }, { isComposing: true }, { ctrlKey: true }, { metaKey: true }]) {
    expect(getReaderShortcut(new KeyboardEvent('keydown', { ...init, ...extra }))).toBeUndefined();
  }
  const field = document.createElement('textarea');
  document.body.append(field);
  field.focus();
  expect(getReaderShortcut(event)).toBeUndefined();
  field.remove();
  const dialog = document.createElement('dialog');
  document.body.append(dialog);
  dialog.open = true;
  expect(getReaderShortcut(event)).toBeUndefined();
});
