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
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

it('releases v0.16.0 with its own What’s New card', () => {
  const pkg = JSON.parse(readFileSync('package.json', 'utf8')) as { version: string };
  const lock = JSON.parse(readFileSync('package-lock.json', 'utf8')) as { version: string; packages: Record<string, { version: string }> };
  expect([pkg.version, lock.version, lock.packages[''].version]).toEqual(['0.16.0', '0.16.0', '0.16.0']);
  expect(WHATS_NEW_VERSION).toBe('0.16');
  expect(translate('en', 'whatsNew.title')).toBe('Reading craft');
  expect(translate('zh-CN', 'whatsNew.title')).toBe('阅读手艺');
});

it.each([['MacIntel', '⌥'], ['Win32', 'Alt']])('lists the Phase 28 keys in their sections on %s', (platform, alt) => {
  vi.spyOn(navigator, 'platform', 'get').mockReturnValue(platform);
  render(<ShortcutsContent />);
  const group = (key: MessageKey) => within(screen.getByRole('heading', { name: translate('en', key) }).closest('section')!);
  const caps = (section: ReturnType<typeof group>, label: MessageKey) =>
    Array.from(section.getByText(translate('en', label)).closest('.shortcut-row')!.querySelectorAll('kbd'), cap => cap.textContent);
  const nav = group('shortcuts.sectionNav');
  const annot = group('shortcuts.sectionAnnot');
  expect(caps(nav, 'shortcuts.secondPass')).toEqual(['Shift', 'H']);
  expect(caps(nav, 'shortcuts.placeholderDrop')).toEqual(['M']);
  expect(caps(nav, 'shortcuts.placeholderGo')).toHaveLength(2);
  expect(caps(annot, 'shortcuts.growSelection')).toEqual([alt, 'Shift', '→ / ←']);
  // A mouse gesture has no key.
  expect(caps(annot, 'shortcuts.selectUnits')).toEqual([]);
});

it('lists only keys the reader actually binds', () => {
  const press = (init: KeyboardEventInit) => getReaderShortcut(new KeyboardEvent('keydown', init))?.command;
  expect(press({ key: 'H', shiftKey: true })).toBe('toggle-second-pass');
  expect(press({ key: 'm' })).toMatch(/placeholder/);
  expect(press({ key: "'", code: 'Quote' })).toBe('placeholder-next');
  expect(press({ key: '"', code: 'Quote', shiftKey: true })).toBe('placeholder-previous');
  const layer = document.body.appendChild(document.createElement('div'));
  layer.className = 'textLayer';
  layer.textContent = 'one two three';
  getSelection()!.setBaseAndExtent(layer.firstChild!, 0, layer.firstChild!, 3);
  expect(press({ key: 'ArrowRight', altKey: true, shiftKey: true })).toBe('select-grow');
  expect(press({ key: 'ArrowLeft', altKey: true, shiftKey: true })).toBe('select-shrink');
});
