// @vitest-environment jsdom

import 'fake-indexeddb/auto';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../src/App';
import { greetingKey, lastOpenedLabel, WelcomeScreen } from '../src/components/layout/WelcomeScreen';
import { WhatsNewCard } from '../src/components/layout/WhatsNewCard';
import { getDatabase, readerStorage } from '../src/core/storage/db';
import { enMessages } from '../src/i18n/en';
import { zhCNMessages } from '../src/i18n/zh-CN';
import { DEFAULT_PREFERENCES } from '../src/store/readerState';
import { closeLibrary, openLibrary } from '../src/store/libraryView';
import { ReaderProvider } from '../src/store/useReaderStore';
import type { PdfDocumentMeta } from '../src/types';
import { middleEllipsis } from '../src/utils/middleEllipsis';

const docMeta: PdfDocumentMeta = { id: 'alpha', name: 'Alpha.pdf', size: 1000, numPages: 10, lastPage: 3, lastOpenedAt: 1 };

beforeEach(async () => {
  vi.stubGlobal('matchMedia', (media: string) => ({ matches: false, media, addEventListener() {}, removeEventListener() {} }));
  localStorage.clear();
  const db = await getDatabase();
  await Promise.all([db.clear('documents'), db.clear('documentBlobs'), db.clear('settings')]);
  await readerStorage.writePreferences({ ...DEFAULT_PREFERENCES, locale: 'en' });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('Phase 16 welcome greeting', () => {
  it('greets by the hour, with the night greeting wrapping past midnight', () => {
    expect([4, 5, 11, 12, 17, 18, 22, 23, 0].map(greetingKey)).toEqual([
      'welcome.greeting.night', 'welcome.greeting.morning', 'welcome.greeting.morning',
      'welcome.greeting.afternoon', 'welcome.greeting.afternoon', 'welcome.greeting.evening',
      'welcome.greeting.evening', 'welcome.greeting.night', 'welcome.greeting.night',
    ]);
  });

  it('keeps Chinese greetings free of full stops and breaks them only at phrase marks', () => {
    for (const key of ['morning', 'afternoon', 'evening', 'night'] as const) {
      const zh = zhCNMessages[`welcome.greeting.${key}`];
      expect(zh).not.toContain('。');
      expect(zh).toContain('​');
      expect(enMessages[`welcome.greeting.${key}`]).not.toContain('​');
    }
  });

  it('renders the hour’s greeting as the desk heading with the clay mark', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 8, 9, 30));
    render(<ReaderProvider><WelcomeScreen openPicker={vi.fn()} dragging={false} /></ReaderProvider>);
    const heading = await screen.findByRole('heading', { level: 1, name: 'Good morning. What shall we read?' });
    expect(heading.querySelector('.welcome-mark')).toHaveAttribute('aria-hidden', 'true');
  });

  it('shows relative times under a week and a short date after', () => {
    const now = new Date(2026, 11, 8, 12).getTime();
    expect(lastOpenedLabel(now - 30_000, now, 'en')).toBe(enMessages['welcome.justNow']);
    expect(lastOpenedLabel(now - 3 * 86_400_000, now, 'en')).toMatch(/3 days ago/);
    expect(lastOpenedLabel(now - 9 * 86_400_000, now, 'en')).toBe('Nov 29');
    expect(lastOpenedLabel(Number.NaN, now, 'en')).toBeUndefined();
  });
});

describe('Phase 16 welcome composer', () => {
  it('shows only the composer drop target while dragging files over the desk', async () => {
    const { container } = render(<App />);
    const search = await screen.findByRole('searchbox', { name: 'Search recent documents' });
    const shell = container.querySelector('.app-shell')!;
    fireEvent.dragEnter(shell, { dataTransfer: { types: ['Files'] } });
    expect(search.closest('.welcome-composer')).toHaveAttribute('data-dragging', 'true');
    expect(search).toHaveAttribute('placeholder', 'Release to open the PDF');
    expect(container.querySelector('.drop-overlay')).toBeNull();
  });

  it('opens the picker on an empty submit, the first match on a query, and shows the drop state', async () => {
    const db = await getDatabase();
    await db.put('documents', docMeta);
    const openPicker = vi.fn();
    const view = render(<ReaderProvider><WelcomeScreen openPicker={openPicker} dragging={false} /></ReaderProvider>);
    const search = await screen.findByRole('searchbox', { name: 'Search recent documents' });
    expect(search.closest('form')).toHaveAttribute('role', 'search');
    fireEvent.submit(search.closest('form')!);
    expect(openPicker).toHaveBeenCalledOnce();

    expect(await screen.findByRole('button', { name: /Resume Alpha\.pdf/ })).toBeVisible();
    fireEvent.change(search, { target: { value: 'nothing here' } });
    fireEvent.submit(search.closest('form')!);
    expect(openPicker).toHaveBeenCalledOnce();

    view.rerender(<ReaderProvider><WelcomeScreen openPicker={openPicker} dragging /></ReaderProvider>);
    expect(search.closest('form')).toHaveAttribute('data-dragging', 'true');
    expect(search).toHaveAttribute('placeholder', 'Release to open the PDF');
  });

  it('offers first steps instead of a built-in sample when there are no recents', async () => {
    render(<ReaderProvider><WelcomeScreen openPicker={vi.fn()} dragging={false} /></ReaderProvider>);
    expect(await screen.findByRole('heading', { level: 2, name: 'First steps' })).toBeVisible();
    expect(screen.queryByRole('button', { name: /sample/i })).toBeNull();
    expect(screen.getByRole('button', { name: 'Open local PDF' })).toBeVisible();
    await waitFor(() => expect(screen.queryByRole('status')).toBeNull());
  });
});

describe('WhatsNewCard', () => {
  it('marks the version seen without a card on a new install', async () => {
    render(<WhatsNewCard />);
    await waitFor(() => expect(localStorage.getItem('lexipdf-whats-new')).toBe('0.14'));
    expect(screen.queryByRole('complementary', { name: 'A library that remembers' })).toBeNull();
  });

  it('shows the card to an existing user until they dismiss it', async () => {
    const db = await getDatabase();
    await db.put('documents', docMeta);
    localStorage.setItem('lexipdf-whats-new', '0.13');
    const view = render(<WhatsNewCard />);
    expect(await screen.findByRole('complementary', { name: 'A library that remembers' })).toBeVisible();
    act(() => openLibrary());
    expect(screen.queryByRole('complementary')).toBeNull();
    act(() => closeLibrary());
    expect(screen.getByRole('complementary', { name: 'A library that remembers' })).toBeVisible();
    expect(localStorage.getItem('lexipdf-whats-new')).toBe('0.13');
    fireEvent.click(screen.getByRole('button', { name: 'Got it' }));
    expect(screen.queryByRole('complementary', { name: 'A library that remembers' })).toBeNull();
    expect(localStorage.getItem('lexipdf-whats-new')).toBe('0.14');
    view.unmount();

    const listDocuments = vi.spyOn(readerStorage, 'listDocuments');
    await act(async () => { render(<WhatsNewCard />); });
    expect(listDocuments).not.toHaveBeenCalled();
    expect(screen.queryByRole('complementary', { name: 'A library that remembers' })).toBeNull();
  });
});

describe('middle ellipsis', () => {
  it('keeps short names, the extension and both ends, and weighs CJK as two columns', () => {
    expect(middleEllipsis('Short.pdf', 40)).toBe('Short.pdf');
    const long = middleEllipsis('A very long conference paper about attention and memory.pdf', 30);
    expect(long).toContain('…');
    expect(long.startsWith('A very long')).toBe(true);
    expect(long.endsWith('.pdf')).toBe(true);
    expect(long.length).toBeLessThanOrEqual(30);
    const cjk = middleEllipsis('深度学习中的注意力机制与记忆网络综述论文.pdf', 20);
    expect(cjk).toContain('…');
    expect(cjk.endsWith('.pdf')).toBe(true);
    expect([...cjk.replace('.pdf', '')].length).toBeLessThan(12);
  });
});
