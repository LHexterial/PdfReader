// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { ShortcutsContent } from '../src/components/layout/ShortcutsModal';
import { WHATS_NEW_VERSION } from '../src/components/layout/WhatsNewCard';
import { translate, type MessageKey } from '../src/i18n';
import { getReaderShortcut } from '../src/utils/shortcuts';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it('releases v0.17.0 with its own What’s New card', () => {
  const pkg = JSON.parse(readFileSync('package.json', 'utf8')) as { version: string };
  const lock = JSON.parse(readFileSync('package-lock.json', 'utf8')) as { version: string; packages: Record<string, { version: string }> };
  expect([pkg.version, lock.version, lock.packages[''].version]).toEqual(['0.17.0', '0.17.0', '0.17.0']);
  expect(WHATS_NEW_VERSION).toBe('0.17');
  expect(translate('en', 'whatsNew.title')).toBe('Research desk');
  expect(translate('zh-CN', 'whatsNew.title')).toBe('研究书桌');
});

it.each([['MacIntel', '⌘', '⌥'], ['Win32', 'Ctrl', 'Alt']])('lists the Phase 29 keys in their sections on %s', (platform, ctrl, alt) => {
  vi.spyOn(navigator, 'platform', 'get').mockReturnValue(platform);
  render(<ShortcutsContent />);
  const caps = (section: MessageKey, label: MessageKey) => Array.from(
    within(screen.getByRole('heading', { name: translate('en', section) }).closest('section')!)
      .getByText(translate('en', label)).closest('.shortcut-row')!.querySelectorAll('kbd'), cap => cap.textContent);
  expect(caps('shortcuts.sectionWindows', 'shortcuts.saveLayout')).toEqual([ctrl, alt, 'S']);
  expect(caps('shortcuts.sectionPeek', 'shortcuts.peekOpen')).toEqual(['Shift', 'Enter']);
  expect(caps('shortcuts.sectionPeek', 'shortcuts.peekOpenBeside')).toEqual([alt, 'Enter']);
});

it('lists the layout key the reader actually binds', () => {
  const press = (init: KeyboardEventInit) => getReaderShortcut(new KeyboardEvent('keydown', init))?.command;
  expect(press({ key: 's', code: 'KeyS', ctrlKey: true, altKey: true })).toBe('save-layout');
  expect(press({ key: 'ß', code: 'KeyS', metaKey: true, altKey: true })).toBe('save-layout');
});
