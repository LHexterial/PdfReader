// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { ShortcutsContent } from '../src/components/layout/ShortcutsModal';
import { translate, type MessageKey } from '../src/i18n';
import { getReaderShortcut } from '../src/utils/shortcuts';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it.each([['MacIntel', '⌥'], ['Win32', 'Alt']])('lists the Phase 24 keys in their sections on %s', (platform, alt) => {
  vi.spyOn(navigator, 'platform', 'get').mockReturnValue(platform);
  render(<ShortcutsContent />);
  const group = (key: MessageKey) => within(screen.getByRole('heading', { name: translate('en', key) }).closest('section')!);
  const caps = (section: ReturnType<typeof group>, label: MessageKey) =>
    Array.from(section.getByText(translate('en', label)).closest('.shortcut-row')!.querySelectorAll('kbd'), cap => cap.textContent);
  const nav = group('shortcuts.sectionNav');
  const annot = group('shortcuts.sectionAnnot');
  expect(caps(nav, 'shortcuts.skim')).toEqual(['Shift', 'S']);
  expect(caps(nav, 'shortcuts.skimStep')).toEqual(['Space', 'Page Down']);
  expect(caps(annot, 'shortcuts.marginNotes')).toEqual(['N']);
  expect(caps(annot, 'shortcuts.marginNote')).toEqual(['N']);
  expect(caps(annot, 'shortcuts.nextMarginNote')).toEqual([alt, '↓ / ↑']);
});

it('lists only keys the reader actually binds', () => {
  const press = (init: KeyboardEventInit) => getReaderShortcut(new KeyboardEvent('keydown', init));
  expect(press({ key: 'S', shiftKey: true })?.command).toBe('toggle-skim');
  expect(press({ key: 'n' })?.command).toBe('margin-note-or-toggle');
  expect(press({ key: 'ArrowDown', altKey: true })?.command).toBe('next-margin-note');
  expect(press({ key: 'ArrowUp', altKey: true })?.command).toBe('previous-margin-note');
});
