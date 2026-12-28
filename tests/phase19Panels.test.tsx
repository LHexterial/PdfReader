// @vitest-environment jsdom

import 'fake-indexeddb/auto';
import { readFileSync } from 'node:fs';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../src/App';
import { getDatabase, readerStorage, translationStorage } from '../src/core/storage/db';
import { defaultTranslationSettings } from '../src/core/translation/settings';
import { enMessages } from '../src/i18n/en';
import { zhCNMessages } from '../src/i18n/zh-CN';
import { DEFAULT_PREFERENCES } from '../src/store/readerState';
import type { useTranslationActions } from '../src/store/useTranslationStore';
import { preloadReaderWorkspace, settleReaderStorage } from './readerTestIsolation';
import { menuAction, switchLanguage } from './shellHelpers';

let numPages = 6;
let translations: ReturnType<typeof useTranslationActions>;

vi.mock('../src/core/pdf/loadPdf', () => ({
  loadPdf: () => ({
    promise: Promise.resolve({
      numPages,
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

vi.mock('../src/components/viewer/PdfViewer', async () => {
  const { useTranslationActions } = await import('../src/store/useTranslationStore');
  return { PdfViewer: () => {
    translations = useTranslationActions();
    return <main aria-label="PDF pages" />;
  } };
});

beforeEach(async () => {
  numPages = 6;
  vi.stubGlobal('matchMedia', (media: string) => ({ matches: false, media, addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal('IntersectionObserver', class {
    observe() {}
    disconnect() {}
  });
  localStorage.clear();
  const db = await getDatabase();
  await Promise.all([db.clear('documents'), db.clear('documentBlobs'), db.clear('settings')]);
  await readerStorage.writePreferences({ ...DEFAULT_PREFERENCES, locale: 'en' });
  await translationStorage.writeSettings({ ...defaultTranslationSettings, enableOnlineFallback: false });
  await preloadReaderWorkspace();
});

afterEach(async () => {
  cleanup();
  await settleReaderStorage();
  vi.unstubAllGlobals();
});

async function openPdf(name = 'Field Notes.pdf') {
  const bytes = new TextEncoder().encode(name);
  const file = new File([bytes], name, { type: 'application/pdf' });
  Object.defineProperty(file, 'arrayBuffer', { value: async () => bytes.buffer });
  fireEvent.change(screen.getByLabelText('Select a PDF'), { target: { files: [file] } });
  return screen.findByRole('heading', { name, level: 1 });
}

// The line of a tab row or switcher moves like a segment's thumb, but it isn't one.
const segmentSelectors = '.segments, .locale-segments, .paper-segments, .sliding-indicator:not(.selection-line)';

describe('Phase 19 panel navigation and mode choice', () => {
  it.each([
    ['#navigation-sidebar', 'Navigation', 'navigation', ['Outline', 'Pages', 'Bookmarks', 'Search']],
    ['#reader-inspector', 'Inspector', 'inspector', ['Translate', 'Notes', 'Vocabulary', 'AI']],
  ] as const)('uses sheet tabs with roving keyboard focus in %s', async (selector, label, name, labels) => {
    const { container } = render(<App />);
    await openPdf();
    const tablist = await screen.findByRole('tablist', { name: label });
    const panel = container.querySelector<HTMLElement>(selector)!;
    expect(tablist).toHaveClass('index-tabs');
    expect(panel).toContainElement(tablist);
    expect(panel.querySelector(segmentSelectors)).not.toBeInTheDocument();

    const tabs = within(tablist).getAllByRole('tab');
    expect(tabs.map((tab) => tab.textContent)).toEqual(labels);
    if (name === 'inspector') expect(tabs[2]).toHaveAttribute('id', 'inspector-tab-vocab');
    const expectActive = (index: number) => {
      const active = tabs[index];
      const content = within(panel).getByRole('tabpanel', { name: labels[index] });
      expect(active).toHaveAttribute('aria-selected', 'true');
      expect(active).toHaveAttribute('aria-controls', `${name}-panel`);
      expect(active).toHaveAttribute('tabindex', '0');
      expect(active).toHaveFocus();
      expect(content.id).toBe(`${name}-panel`);
      expect(content).toHaveAttribute('aria-labelledby', active.id);
      for (const inactive of tabs.filter((tab) => tab !== active)) {
        expect(inactive).toHaveAttribute('aria-selected', 'false');
        expect(inactive).not.toHaveAttribute('aria-controls');
        expect(inactive).toHaveAttribute('tabindex', '-1');
      }
    };

    tabs[0].focus();
    expectActive(0);
    const last = tabs.length - 1;
    for (const [from, key, to] of [
      [0, 'ArrowRight', 1], [1, 'End', last], [last, 'ArrowRight', 0], [0, 'ArrowLeft', last], [last, 'Home', 0],
    ] as const) {
      fireEvent.keyDown(tabs[from], { key });
      expectActive(to);
    }
  });

  it('gives Search an icon fallback and a localized name and tooltip', async () => {
    render(<App />);
    await openPdf();
    const tabs = within(await screen.findByRole('tablist', { name: 'Navigation' }));
    const search = tabs.getByRole('tab', { name: 'Search' });
    expect(search).toHaveAttribute('data-icon-fallback', 'true');
    expect(search).toHaveAttribute('data-tip', 'Search');
    expect(search).toHaveAttribute('aria-label', 'Search');
    expect(search.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
    expect(search.querySelector('.index-tab-label')).toHaveTextContent('Search');

    const css = readFileSync('src/components/layout/LeftSidebar.css', 'utf8');
    expect(css).toMatch(/\.left-sidebar\s*\{[^}]*container-type:\s*inline-size/);
    expect(css).toMatch(/@container \(width < 280px\)\s*\{\s*[^{}]+\[data-icon-fallback="true"\] \.index-tab-label\s*\{\s*display:\s*none/);

    await switchLanguage('中文');
    expect(tabs.getAllByRole('tab').map((tab) => tab.textContent)).toEqual(['目录', '页面', '书签', '搜索']);
    expect(tabs.getByRole('tab', { name: '搜索' })).toHaveAttribute('data-tip', '搜索');
  });

  it('switches Lookup and Page Bilingual with a text radiogroup inside Translate', async () => {
    const { container } = render(<App />);
    await openPdf();
    const group = await screen.findByRole('radiogroup', { name: 'Translation view' });
    expect(group).toHaveClass('text-switcher');
    expect(screen.getByRole('tabpanel', { name: 'Translate' })).toContainElement(group);
    expect(container.querySelector(`.reader-sidebar :is(${segmentSelectors})`)).not.toBeInTheDocument();
    const modes = within(group);
    const lookup = modes.getByRole('radio', { name: 'Lookup', checked: true });
    const bilingual = modes.getByRole('radio', { name: 'Page Bilingual', checked: false });

    const expectMode = (active: HTMLElement, inactive: HTMLElement) => {
      expect(active).toHaveFocus();
      expect(active).toHaveAttribute('aria-checked', 'true');
      expect(active).toHaveAttribute('tabindex', '0');
      expect(inactive).toHaveAttribute('aria-checked', 'false');
      expect(inactive).toHaveAttribute('tabindex', '-1');
      expect(screen.getByRole('region', { name: active.textContent! })).toBeVisible();
    };
    lookup.focus();
    expectMode(lookup, bilingual);
    for (const [from, key, to] of [
      [lookup, 'ArrowRight', bilingual], [bilingual, 'ArrowLeft', lookup],
      [lookup, 'End', bilingual], [bilingual, 'Home', lookup],
    ] as const) {
      fireEvent.keyDown(from, { key });
      expectMode(to, from);
    }
  });
});

describe('Phase 19 Inspector content', () => {
  const css = readFileSync('src/components/layout/RightInspector.css', 'utf8');

  it('centers the bilingual Translate hint and keeps the header and footer outside the scroller', async () => {
    render(<App />);
    await openPdf();
    const panel = await screen.findByRole('tabpanel', { name: 'Translate' });
    const hint = within(panel).getByText('Select text on the page, or type a word.');
    const resting = hint.closest('.translate-resting');
    expect(resting?.querySelector('[data-ornament="spot-lookup-history"]')).toHaveAttribute('data-still');
    expect(panel).toHaveClass('scroll-area');
    expect(panel.previousElementSibling).toHaveClass('sidebar-head');
    expect(panel.nextElementSibling).toHaveClass('document-details');
    expect(css).toMatch(/\.translate-resting, [^{]+\{[^}]*flex: 1;[^}]*justify-content: center/);
    expect(css).toMatch(/\.inspector-body \{[^}]*flex: 1;[^}]*min-height: 0;[^}]*overflow-y: auto/);
    await switchLanguage('中文');
    expect(within(panel).getByText('在页面上选中文字，或输入词句查询')).toBeVisible();
  });

  it('uses the Inspector scroller for results and an internal history scroller when the selection clears', async () => {
    render(<App />);
    await openPdf();
    const panel = await screen.findByRole('tabpanel', { name: 'Translate' });
    const input = within(panel).getByRole('textbox', { name: 'Look up or translate' });
    fireEvent.change(input, { target: { value: 'abstract' } });
    fireEvent.submit(input.closest('form')!);
    expect(panel.querySelector('.translate-resting')).not.toBeInTheDocument();
    expect(panel.querySelector('.inspector-translation')).toBeInTheDocument();
    expect(panel.querySelector('.translate-panel')).not.toHaveAttribute('data-idle-lookup');
    const history = await within(panel).findByRole('region', { name: 'Passages this session' });
    expect(within(history).getByRole('list')).toHaveClass('scroll-area');

    act(() => translations.select({
      text: 'ephemeral', cleanedText: 'ephemeral', isSingleWord: true, pageNumber: 1,
      contextSentence: 'The ephemeral signal vanished.', anchorRect: new DOMRect(0, 0, 20, 10), normalizedRects: [],
    }));
    act(() => translations.resetPdfSelection());
    expect(panel.querySelector('.inspector-translation')).not.toBeInTheDocument();
    expect(panel.querySelector('.translate-panel')).toHaveAttribute('data-idle-lookup');
    expect(panel.querySelector('.translate-resting')).not.toBeInTheDocument();
    expect(history).toBeVisible();
    expect(css).toMatch(/\[data-idle-lookup\] \.translation-history-list \{[^}]*flex: 1;[^}]*min-height: 0;[^}]*overflow-y: auto/);
    fireEvent.click(within(history).getByRole('button', { name: 'Clear history' }));
    expect(panel.querySelector('.translate-resting')).toBeVisible();
  });

  it('centers the Notes and Vocabulary drawings and keeps their available actions', async () => {
    render(<App />);
    await openPdf();
    fireEvent.click(await screen.findByRole('tab', { name: 'Notes' }));
    const notes = within(screen.getByRole('tabpanel', { name: 'Notes' }));
    const newNote = await notes.findByRole('button', { name: 'New sticky note' });
    const empty = newNote.closest<HTMLElement>('.illustrated-empty')!;
    expect(empty.querySelector('[data-illustration="notes"]')).toHaveAttribute('width', '132');
    expect(within(empty).getByText('Select text or use the annotation tools to add a note.')).toBeVisible();
    expect(within(empty).getAllByRole('button')).toHaveLength(1);

    fireEvent.click(screen.getByRole('tab', { name: 'Vocabulary' }));
    const vocabulary = within(screen.getByRole('tabpanel', { name: 'Vocabulary' }));
    const hint = await vocabulary.findByText('Bookmark a word from the selection popover to save it here.');
    expect(hint.closest('.vocab-empty')?.querySelector('[data-ornament="spot-vocabulary"]')).toBeVisible();
    expect(css).toMatch(/\.study-panel > :is\(\.illustrated-empty, \.vocab-empty\) \{[^}]*flex: 1;[^}]*justify-content: center/);
    expect(css).toMatch(/\.vocab-empty \.ornament \{ width: 132px/);
  });
});

describe('Phase 19 document facts', () => {
  it.each([
    [6, '6 pages · 15 B · Page 1 of 6', '6 页 · 15 B · 第 1 / 6 页', 'Page 1 of 6 · 17%', '第 1 / 6 页 · 17%'],
    [1, '1 page · 15 B · Page 1 of 1', '1 页 · 15 B · 第 1 / 1 页', 'Page 1 of 1 · 100%', '第 1 / 1 页 · 100%'],
  ])('shows a collapsed bilingual details summary for a %i-page document', async (pages, english, chinese, progress, progressZh) => {
    numPages = pages;
    const name = 'Field Notes.pdf';
    render(<App />);
    const title = await openPdf(name);
    expect(title).toHaveTextContent(name);
    expect(screen.getByRole('tab', { name, selected: true })).toHaveTextContent(name);

    const details = await screen.findByRole('region', { name: 'Document details' });
    const toggle = within(details).getByRole('button', { name: english });
    const body = document.getElementById('document-details-body')!;
    expect(details).toHaveAttribute('data-tip', name);
    expect(toggle).toHaveAttribute('data-tip', name);
    expect(toggle).toHaveAttribute('aria-controls', body.id);
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(body).not.toBeVisible();
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(body).toBeVisible();
    expect(within(body).getByText('Pages')).toBeVisible();
    expect(within(body).getByText(String(pages))).toBeVisible();
    expect(within(body).getByText('File size')).toBeVisible();
    expect(within(body).getByText('15 B')).toBeVisible();
    expect(details).not.toHaveTextContent(name);
    expect(details.querySelector('progress, .details-name')).not.toBeInTheDocument();
    expect(within(body).getByText(progress)).toBeVisible();
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'false');

    // The progress line belongs to the facts the overview shows until it has read the paper's head, which it
    // re-reads on every expansion, so check the Chinese line right after expanding, not after the language switch.
    await switchLanguage('中文');
    fireEvent.click(toggle);
    expect(within(body).getByText(progressZh)).toBeVisible();
    fireEvent.click(toggle);
    expect(within(details).getByRole('button', { name: chinese })).toHaveAttribute('aria-expanded', 'false');
    expect(body).not.toBeVisible();
    expect(Object.keys(enMessages).sort()).toEqual(Object.keys(zhCNMessages).sort());
    expect(Object.values(zhCNMessages).some((value) => value.endsWith('。'))).toBe(false);
  });

  it.each(['always', 'never'] as const)('shows progress in the appropriate place with bufferBar %s and in Focus mode', async (bufferBar) => {
    await readerStorage.writePreferences({ ...DEFAULT_PREFERENCES, locale: 'en', bufferBar });
    const { container } = render(<App />);
    await openPdf();
    const chromeProgress = () => container.querySelector('.chrome-progress');
    const tabProgress = () => container.querySelector('.document-tab[data-active="true"] .document-tab-progress');
    if (bufferBar === 'always') {
      expect(chromeProgress()).not.toBeInTheDocument();
      expect(tabProgress()).toBeInTheDocument();
    } else {
      expect(chromeProgress()).toBeInTheDocument();
      expect(tabProgress()).not.toBeInTheDocument();
    }
    fireEvent.keyDown(document, { key: 'F', shiftKey: true });
    expect(screen.getByRole('button', { name: 'Exit focus mode' })).toBeVisible();
    expect(chromeProgress()).toBeInTheDocument();
    expect(tabProgress()).not.toBeInTheDocument();
  });

  it.each(['always', 'never'] as const)('shows both fallback counts only without the tab bar (bufferBar %s)', async (bufferBar) => {
    await readerStorage.writePreferences({ ...DEFAULT_PREFERENCES, locale: 'en', bufferBar, leftSidebarOpen: false });
    render(<App />);
    await openPdf('Alpha.pdf');
    await openPdf('Beta.pdf');
    const rail = screen.getByRole('navigation', { name: 'Navigation rail' });
    const railBadge = rail.querySelector('.rail-badge');
    const menuBadge = menuAction('Switch open document…').querySelector('.menu-badge');
    const tabs = screen.queryByRole('tablist', { name: 'Open documents' });
    if (bufferBar === 'always') {
      expect(within(tabs!).getAllByRole('tab')).toHaveLength(2);
      expect(railBadge).not.toBeInTheDocument();
      expect(menuBadge).not.toBeInTheDocument();
    } else {
      expect(tabs).not.toBeInTheDocument();
      expect(railBadge).toHaveTextContent(/^2$/);
      expect(menuBadge).toHaveTextContent(/^2$/);
    }
  });
});
