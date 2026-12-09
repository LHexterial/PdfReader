// @vitest-environment jsdom

import 'fake-indexeddb/auto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../src/App';
import { getDatabase, readerStorage } from '../src/core/storage/db';
import { DEFAULT_PREFERENCES } from '../src/store/readerState';
import { menuAction, runMenuAction } from './shellHelpers';

vi.mock('../src/core/pdf/loadPdf', () => ({
  loadPdf: () => ({
    promise: Promise.resolve({
      numPages: 2,
      getOutline: async () => null,
      getPage: async () => ({
        getViewport: () => ({ width: 612, height: 792, rotation: 0, viewBox: [0, 0, 612, 792] }),
        getTextContent: async () => ({ items: [] }),
        getAnnotations: async () => [],
      }),
    }),
    destroy: async () => undefined,
  }),
}));

vi.mock('../src/components/viewer/PdfViewer', () => ({
  PdfViewer: () => <main aria-label="PDF pages" />,
}));

const preferences = { ...DEFAULT_PREFERENCES, trimMargins: false, leftSidebarOpen: false, rightInspectorOpen: false };

beforeEach(async () => {
  vi.stubGlobal('matchMedia', (media: string) => ({ matches: false, media, addEventListener() {}, removeEventListener() {} }));
  localStorage.clear();
  const db = await getDatabase();
  await Promise.all([db.clear('documents'), db.clear('documentBlobs'), db.clear('settings'), db.clear('bookmarks')]);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

async function openReader(locale: 'en' | 'zh-CN' = 'en') {
  await readerStorage.writePreferences({ ...preferences, locale });
  render(<App />);
  const picker = await screen.findByLabelText(locale === 'en' ? 'Select a PDF' : '选择 PDF 文件');
  const file = new File(['%PDF'], 'Toggle states.pdf', { type: 'application/pdf' });
  Object.defineProperty(file, 'arrayBuffer', { value: async () => new Uint8Array([0x25]).buffer });
  fireEvent.change(picker, { target: { files: [file] } });
  await screen.findByRole('main', { name: 'PDF pages' });
}

function expectSwitch(row: HTMLElement, on: boolean) {
  expect(row).toHaveAttribute('aria-pressed', String(on));
  const indicator = row.querySelector('.menu-switch');
  expect(indicator).toHaveAttribute('aria-hidden', 'true');
  if (on) expect(indicator).toHaveAttribute('data-on', 'true');
  else expect(indicator).not.toHaveAttribute('data-on');
}

describe('Phase 17 physical toggle states', () => {
  it('synchronizes the navigation and inspector toggle attributes with their morph icons', async () => {
    await openReader();
    const top = within(screen.getByRole('banner'));
    for (const [side, panel, label] of [
      ['left', 'navigation-sidebar', 'navigation'],
      ['right', 'reader-inspector', 'inspector'],
    ] as const) {
      const button = top.getByRole('button', { name: `Show ${label}` });
      const morph = button.querySelector('.morph-panel');
      expect(button).toHaveAttribute('aria-controls', panel);
      expect(morph).toHaveAttribute('data-side', side);
      const expectOpen = (open: boolean) => {
        expect(button).toHaveAttribute('aria-pressed', String(open));
        expect(button).toHaveAttribute('aria-expanded', String(open));
        if (open) expect(morph).toHaveAttribute('data-open', 'true');
        else expect(morph).not.toHaveAttribute('data-open');
      };
      expectOpen(false);
      fireEvent.click(button);
      expectOpen(true);
      fireEvent.click(button);
      expectOpen(false);
    }
  });

  it('uses a recessed well, a clay bar and a contrast outline while reserving row fill for hover or focus', () => {
    const css = readFileSync(resolve(__dirname, '../src/styles/app.css'), 'utf8');
    const pressed = '.icon-button[aria-pressed="true"]';
    const textToggles = ['.study-chip', '.study-filter', '.tool-mode-banner .button'];
    // Rule bodies keyed by selector list, read with the enclosing @media (if any) so overrides can be told apart.
    const rules = [...css.matchAll(/([^{}]+)\{([^{}]+)\}/g)].map(([, selector, body]) => ({
      selectors: selector.split(/,(?![^(]*\))/).map((part) => part.trim()), body,
    }));
    const rule = (selector: string, extra?: (body: string) => boolean) => rules.find(({ selectors, body }) => (
      selectors.includes(selector) && (!extra || extra(body))))?.body;
    const well = rule(pressed, (body) => body.includes('--pressed-fill'));
    expect(well).toMatch(/background:\s*var\(--pressed-fill\)/);
    expect(well).toMatch(/box-shadow:\s*var\(--pressed-shadow\)/);
    expect(well).toMatch(/color:\s*var\(--pressed-ink\)/);
    // Text toggles share the same well, so "on" is never the hover colour alone.
    for (const toggle of textToggles) expect(rule(`${toggle}[aria-pressed="true"]`)).toBe(well);
    const bar = rule('.icon-button[aria-pressed]::after');
    expect(bar).toMatch(/width:\s*12px;\s*height:\s*3px/);
    expect(bar).toMatch(/background:\s*var\(--pressed-bar\)/);
    for (const toggle of textToggles) expect(rule(`${toggle}[aria-pressed]::after`)).toBe(bar);
    expect(rule(`:is(.icon-button, ${textToggles.join(', ')})[aria-pressed="true"]::after`))
      .toMatch(/transform:\s*scaleX\(1\);\s*opacity:\s*1/);
    const contrastBlock = css.slice(css.indexOf('@media (prefers-contrast: more), (forced-colors: active)'));
    const [, outlineSelectors, outlineBody] = contrastBlock.match(/\{([^{}]+)\{([^{}]+)\}/)!;
    const outline = { selectors: outlineSelectors.split(/,(?![^(]*\))/).map((part) => part.trim()), body: outlineBody };
    expect(outline.selectors).toEqual(expect.arrayContaining([pressed, `:is(${textToggles.join(', ')})[aria-pressed="true"]`]));
    expect(outline.body).toMatch(/outline:\s*2px solid var\(--focus-ring\);\s*outline-offset:\s*-2px/);
    expect(css).toMatch(/@media \(forced-colors: active\)\s*\{[^{}]*::after[^{}]*\{\s*background: Highlight;\s*forced-color-adjust: none;/);
    const hoverRules = [...css.matchAll(/([^{}]+)\{([^{}]+)\}/g)]
      .filter(([, selector, body]) => selector.includes('.popover-panel button') && /background:\s*var\(--hover\)/.test(body))
      .map(([, selector]) => selector.trim());
    expect(hoverRules).toEqual(['.popover-panel button:hover:not(:disabled), .popover-panel button:focus-visible']);
  });

  it('renders More menu switches and places a check only on the selected fit choice', async () => {
    await openReader();
    for (const label of ['Reading lamp', 'Reading ruler', 'Inline word gloss', 'Trim margins', 'Two-page view', 'Bookmark this page']) {
      expectSwitch(menuAction(label), false);
    }
    expect(menuAction('Fit width').querySelector('.menu-check')).toBeNull();
    expect(menuAction('Fit page').querySelector('.menu-check')).toBeInTheDocument();
    runMenuAction('Fit width');
    expect(menuAction('Fit width').querySelector('.menu-check')).toBeInTheDocument();
    expect(menuAction('Fit page').querySelector('.menu-check')).toBeNull();
    for (const [off, on] of [
      ['Reading lamp', 'Reading lamp'], ['Reading ruler', 'Reading ruler'],
      ['Inline word gloss', 'Inline word gloss'], ['Trim margins', 'Trim margins'],
      ['Two-page view', 'Two-page view'], ['Bookmark this page', 'Remove page bookmark'],
    ] as const) {
      runMenuAction(off);
      await waitFor(() => expectSwitch(menuAction(on), true));
    }
    const gloss = menuAction('Inline word gloss');
    fireEvent.keyDown(document, { key: 'g' });
    expectSwitch(gloss, false);
    await waitFor(async () => expect(await readerStorage.readPreferences()).toMatchObject({
      fitMode: 'fit-width', trimMargins: true, viewMode: 'double',
    }));
  });

  it('shows fit and actual-size checks and updates the trim switch while Zoom stays open', async () => {
    await openReader();
    const trigger = screen.getByRole('button', { name: 'Zoom menu' });
    const zoom = () => within(screen.getByRole('group', { name: 'Zoom menu' }));
    fireEvent.click(trigger);
    expect(zoom().getByRole('button', { name: 'Fit page' }).querySelector('.menu-check')).toBeInTheDocument();
    const trim = zoom().getByRole('button', { name: 'Trim margins' });
    expectSwitch(trim, false);
    fireEvent.click(trim);
    expectSwitch(trim, true);
    fireEvent.click(zoom().getByRole('button', { name: 'Actual size (100%)' }));
    fireEvent.click(trigger);
    expect(zoom().getByRole('button', { name: 'Actual size (100%)' }).querySelector('.menu-check')).toBeInTheDocument();
    for (const label of ['Fit width', 'Fit page']) {
      expect(zoom().getByRole('button', { name: label }).querySelector('.menu-check')).toBeNull();
    }
    await waitFor(async () => expect(await readerStorage.readPreferences()).toMatchObject({
      fitMode: 'manual', trimMargins: true,
    }));
  });

  it.each([
    ['en', 'Command palette', 'Trim margins', 'Off', 'On'],
    ['zh-CN', '命令面板', '裁掉页边空白', '已关', '已开'],
  ] as const)('updates the %s palette tag after running a toggle', async (locale, title, label, off, on) => {
    await openReader(locale);
    async function openPalette() {
      fireEvent.keyDown(document, { key: 'k', ctrlKey: true });
      return within(await screen.findByRole('dialog', { name: title }));
    }
    function findTrim(palette: Awaited<ReturnType<typeof openPalette>>) {
      fireEvent.change(palette.getByRole('combobox'), { target: { value: label } });
      return palette.getByRole('option', { name: new RegExp(`^${label}`) });
    }
    const first = findTrim(await openPalette());
    expect(first.querySelector('.palette-state')).toHaveTextContent(off);
    expect(first.querySelector('.palette-state')).not.toHaveAttribute('data-on');
    fireEvent.click(first);
    await waitFor(async () => expect((await readerStorage.readPreferences())?.trimMargins).toBe(true));
    const palette = await openPalette();
    const updated = findTrim(palette).querySelector('.palette-state');
    expect(updated).toHaveTextContent(on);
    expect(updated).toHaveAttribute('data-on', 'true');
    if (locale === 'en') {
      fireEvent.change(palette.getByRole('combobox'), { target: { value: 'fit' } });
      expect(palette.getByRole('option', { name: /^Fit page/ }).querySelector('.palette-state')).toHaveTextContent('Current');
      expect(palette.getByRole('option', { name: /^Fit width/ }).querySelector('.palette-state')).toBeNull();
    }
  });

  it.each(['rail', 'overflow'] as const)('closes the open documents popover on a second %s trigger click', async (source) => {
    await openReader();
    const rail = within(screen.getByRole('navigation', { name: 'Navigation rail' }));
    const buffers = rail.getByRole('button', { name: 'Open documents' });
    let trigger = buffers;
    if (source === 'overflow') {
      const strip = screen.getByRole('tablist', { name: 'Open documents' });
      Object.defineProperties(strip, { clientWidth: { value: 100 }, scrollWidth: { value: 200 } });
      fireEvent.scroll(strip);
      trigger = screen.getByRole('button', { name: 'All 1' });
    }
    const expectBuffers = (open: boolean) => {
      expect(buffers).toHaveAttribute('aria-pressed', String(open));
      expect(buffers).toHaveAttribute('aria-expanded', String(open));
    };
    expectBuffers(false);
    fireEvent.pointerDown(trigger);
    fireEvent.click(trigger);
    const panel = await screen.findByRole('dialog', { name: 'Open documents' });
    expectBuffers(true);

    const icon = trigger.querySelector('svg')!;
    fireEvent.pointerDown(icon);
    expect(panel).toBeInTheDocument();
    fireEvent.click(icon);
    expect(panel).not.toBeInTheDocument();
    expectBuffers(false);
  });
});
