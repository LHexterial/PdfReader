// @vitest-environment jsdom

import 'fake-indexeddb/auto';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../src/App';
import { SettingsHost } from '../src/components/layout/SettingsHost';
import type { SettingsCategory } from '../src/components/layout/shellActions';
import { getDatabase, readerStorage, translationStorage } from '../src/core/storage/db';
import { DEFAULT_PREFERENCES } from '../src/store/readerState';
import { TranslationProvider, useTranslationActions, useTranslationState } from '../src/store/useTranslationStore';
import { preloadReaderWorkspace, settleReaderStorage } from './readerTestIsolation';
import { openSettings } from './shellHelpers';

let mobile = false;

beforeEach(async () => {
  mobile = false;
  vi.stubGlobal('matchMedia', (media: string) => ({
    matches: mobile && media.includes('max-width: 760px'), media, addEventListener() {}, removeEventListener() {},
  }));
  localStorage.clear();
  const db = await getDatabase();
  await Promise.all([db.clear('documents'), db.clear('documentBlobs'), db.clear('settings')]);
  await readerStorage.writePreferences({ ...DEFAULT_PREFERENCES, locale: 'en' });
  await preloadReaderWorkspace();
});

afterEach(async () => {
  cleanup();
  await settleReaderStorage();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const categories = ['General', 'Reading', 'Ambience', 'Papers', 'Translation & AI', 'Vocabulary', 'Backup & sync', 'Shortcuts', 'About'];

describe('Phase 16 unified settings', () => {
  it('lists every category in a vertical tablist with arrow, Home and End keys', async () => {
    const focus = vi.spyOn(HTMLElement.prototype, 'focus');
    render(<App />);
    const dialog = await openSettings();
    const general = within(dialog).getByRole('tab', { name: 'General', selected: true });
    expect(general).toHaveFocus();
    expect(general).toHaveAttribute('id', 'settings-nav-general');
    const close = within(dialog).getByRole('button', { name: 'Close settings' });
    expect(close.compareDocumentPosition(general) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const focusCall = focus.mock.contexts.indexOf(general);
    expect(focus.mock.calls[focusCall]).toEqual([{ preventScroll: true }]);
    expect(dialog).toHaveAttribute('id', 'reader-settings');
    expect(dialog).toHaveAttribute('data-view', 'detail');
    const list = within(dialog).getByRole('tablist', { name: 'Settings categories' });
    expect(list).toHaveAttribute('aria-orientation', 'vertical');
    const tabs = within(list).getAllByRole('tab');
    expect(tabs.map((tab) => tab.textContent)).toEqual(categories);
    expect(general).toHaveAttribute('tabindex', '0');
    expect(await within(dialog).findByRole('heading', { level: 2, name: 'General' })).toBeVisible();

    fireEvent.keyDown(tabs[0], { key: 'ArrowDown' });
    const reading = await within(list).findByRole('tab', { name: 'Reading', selected: true });
    expect(reading).toHaveFocus();
    expect(await within(dialog).findByRole('heading', { level: 2, name: 'Reading' })).toBeVisible();
    fireEvent.keyDown(reading, { key: 'End' });
    expect(await within(list).findByRole('tab', { name: 'About', selected: true })).toHaveFocus();
    expect(await within(dialog).findByRole('heading', { level: 2, name: 'About LexiPDF' })).toBeVisible();
    fireEvent.keyDown(within(list).getByRole('tab', { name: 'About' }), { key: 'ArrowDown' });
    expect(await within(list).findByRole('tab', { name: 'General', selected: true })).toHaveFocus();
    fireEvent.keyDown(within(list).getByRole('tab', { name: 'General' }), { key: 'ArrowUp' });
    expect(await within(list).findByRole('tab', { name: 'About', selected: true })).toHaveFocus();
    fireEvent.keyDown(within(list).getByRole('tab', { name: 'About' }), { key: 'Home' });
    expect(await within(list).findByRole('tab', { name: 'General', selected: true })).toHaveFocus();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Close settings' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('selects Translation while it loads and keeps both settings states in sync', async () => {
    let finishLoading!: () => void;
    const pending = new Promise<undefined>((resolve) => { finishLoading = () => resolve(undefined); });
    vi.spyOn(translationStorage, 'readSettings').mockReturnValue(pending);
    function Harness() {
      const [category, setCategory] = useState<SettingsCategory | null>('shortcuts');
      const { settingsOpen } = useTranslationState();
      const translations = useTranslationActions();
      return <>
        <output aria-label="Settings category">{category ?? 'closed'}</output>
        <output aria-label="Translation flag">{String(settingsOpen)}</output>
        <button type="button" onClick={translations.openSettings}>Open translation externally</button>
        <SettingsHost category={category} onCategory={setCategory} />
      </>;
    }
    render(<TranslationProvider><Harness /></TranslationProvider>);
    const dialog = await screen.findByRole('dialog', { name: 'Keyboard shortcuts' });
    const tabs = within(dialog);
    fireEvent.click(tabs.getByRole('tab', { name: 'Translation & AI' }));
    expect(tabs.getByRole('tab', { name: 'Translation & AI', selected: true })).toBeInTheDocument();
    expect(screen.getByLabelText('Settings category')).toHaveTextContent('translation');
    expect(screen.getByLabelText('Translation flag')).toHaveTextContent('true');
    expect(await tabs.findByText('Loading translation settings…')).toBeVisible();

    await act(async () => finishLoading());
    expect(await tabs.findByRole('button', { name: 'Save settings' })).toBeVisible();
    fireEvent.click(tabs.getByRole('tab', { name: 'Shortcuts' }));
    expect(tabs.getByRole('tab', { name: 'Shortcuts', selected: true })).toBeInTheDocument();
    expect(screen.getByLabelText('Settings category')).toHaveTextContent('shortcuts');
    expect(screen.getByLabelText('Translation flag')).toHaveTextContent('false');

    fireEvent.click(screen.getByRole('button', { name: 'Open translation externally' }));
    expect(tabs.getByRole('tab', { name: 'Translation & AI', selected: true })).toBeInTheDocument();
    expect(screen.getByLabelText('Settings category')).toHaveTextContent('translation');
    fireEvent.click(tabs.getByRole('button', { name: 'Close settings' }));
    expect(screen.getByLabelText('Settings category')).toHaveTextContent('closed');
    expect(screen.getByLabelText('Translation flag')).toHaveTextContent('false');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('switches the theme from the General cards and keeps the pressed card in step', async () => {
    const { container } = render(<App />);
    const dialog = await openSettings();
    const cards = within(await within(dialog).findByRole('group', { name: 'Interface theme' }));
    expect(cards.getByRole('button', { name: 'Paper' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(cards.getByRole('button', { name: 'Dark' }));
    await waitFor(() => expect(container.querySelector('.app-shell')).toHaveAttribute('data-theme', 'dark'));
    expect(cards.getByRole('button', { name: 'Dark' })).toHaveAttribute('aria-pressed', 'true');
    expect(cards.getByRole('button', { name: 'Paper' })).toHaveAttribute('aria-pressed', 'false');
    await waitFor(async () => expect((await readerStorage.readPreferences())?.theme).toBe('dark'));
  });

  it('opens on the Shortcuts pane from the question mark key', async () => {
    render(<App />);
    await screen.findByRole('button', { name: 'More' });
    fireEvent.keyDown(document, { key: '?', shiftKey: true });
    const dialog = await screen.findByRole('dialog', { name: 'Keyboard shortcuts' });
    expect(dialog).toHaveAttribute('id', 'reader-shortcuts');
    expect(within(dialog).getByRole('tab', { name: 'Shortcuts', selected: true })).toHaveFocus();
    expect(within(dialog).getByText('Open the command palette')).toBeVisible();
  });

  it('shows one pane at a time on phones, with Back to the category list', async () => {
    mobile = true;
    const focus = vi.spyOn(HTMLElement.prototype, 'focus');
    render(<>
      <style>{'.settings-dialog[data-view="detail"] .settings-nav { display: none; }'}</style>
      <App />
    </>);
    const dialog = await openSettings();
    expect(dialog).toHaveAttribute('data-view', 'detail');
    const pane = within(dialog).getByRole('tabpanel');
    expect(pane).toHaveFocus();
    expect(focus.mock.calls[focus.mock.contexts.indexOf(pane)]).toEqual([{ preventScroll: true }]);
    fireEvent.click(within(dialog).getByRole('button', { name: 'All settings' }));
    expect(dialog).toHaveAttribute('data-view', 'list');
    expect(dialog).toHaveAttribute('aria-labelledby', 'settings-dialog-title');
    expect(within(dialog).getByRole('tab', { name: 'General', selected: true })).toHaveFocus();
    fireEvent.click(within(dialog).getByRole('tab', { name: 'Papers' }));
    expect(dialog).toHaveAttribute('data-view', 'detail');
    expect(await within(dialog).findByRole('heading', { level: 2, name: 'Reading papers' })).toBeVisible();
    expect(pane).toHaveFocus();
  });

  it('shows the desktop interface scale control in General settings and syncs with desktop zoom changes', async () => {
    const view = render(<App />);
    const webDialog = await openSettings();
    await within(webDialog).findByRole('group', { name: 'Interface theme' });
    expect(within(webDialog).queryByLabelText('Interface scale')).toBeNull();
    view.unmount();

    const listeners = new Set<(factor: number) => void>();
    const setZoomFactor = vi.fn(async (factor: number) => {
      for (const listener of listeners) listener(factor);
      return factor;
    });
    window.lexipdfDesktop = {
      setConsumer: vi.fn(),
      getZoomFactor: vi.fn(async () => 1.15),
      setZoomFactor,
      onZoomChange: (listener) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
      zoomRange: { min: 0.75, max: 1.5, step: 0.05 },
    };
    try {
      render(<App />);
      const dialog = await openSettings();
      const slider = await within(dialog).findByRole('slider', { name: 'Interface scale' });
      await waitFor(() => expect(slider).toHaveValue('115'));
      fireEvent.click(within(dialog).getByRole('button', { name: 'Increase interface scale' }));
      expect(setZoomFactor).toHaveBeenCalledWith(1.2);
      expect(slider).toHaveValue('120');
      fireEvent.click(within(dialog).getByRole('button', { name: 'Reset to 100%' }));
      expect(setZoomFactor).toHaveBeenCalledWith(1);
      expect(slider).toHaveValue('100');
      act(() => { for (const listener of listeners) listener(0.85); });
      expect(slider).toHaveValue('85');
    } finally {
      delete window.lexipdfDesktop;
    }
  });
});

it('runs desktop subscription checks only on click with no settings payload', async () => {
  const check = vi.fn(async () => ({ responses: true, acp: false }));
  window.lexipdfDesktop = { setConsumer: vi.fn(), checkSubscriptionProtocols: check };
  try {
    render(<App />);
    const dialog = within(await openSettings());
    fireEvent.click(dialog.getByRole('tab', { name: 'Translation & AI' }));
    const button = await dialog.findByRole('button', { name: 'Run offline check' });
    expect(check).not.toHaveBeenCalled();
    fireEvent.click(button);
    expect(await dialog.findByText('ChatGPT · Sample stream · Passed')).toBeVisible();
    expect(dialog.getByText('Google ACP · Reject file request · Failed')).toBeVisible();
    expect(check.mock.calls).toEqual([[]]);
  } finally { delete window.lexipdfDesktop; }
});
