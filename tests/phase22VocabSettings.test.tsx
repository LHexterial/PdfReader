// @vitest-environment jsdom

import 'fake-indexeddb/auto';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import VocabularySettings from '../src/components/layout/VocabularySettings';
import { getDatabase, readerStorage } from '../src/core/storage/db';
import { HistoryProvider } from '../src/store/useHistoryStore';
import { loadKnownWords, markKnown } from '../src/store/useKnownWords';
import { DEFAULT_PREFERENCES } from '../src/store/readerState';
import { ReaderProvider, useReaderActions } from '../src/store/useReaderStore';
import * as download from '../src/utils/download';

beforeEach(async () => {
  localStorage.clear();
  const db = await getDatabase();
  await Promise.all([db.clear('documents'), db.clear('vocab'), db.clear('settings')]);
  await readerStorage.writePreferences({ ...DEFAULT_PREFERENCES, locale: 'en' });
  await loadKnownWords(true);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('WP8 Settings › Vocabulary pane', () => {
  it('persists every preference, preserves glossTier on Off (R14) and keeps sliders ordered', async () => {
    const onOpenAmbience = vi.fn();
    let reader!: ReturnType<typeof useReaderActions>;
    function Harness() {
      reader = useReaderActions();
      return <VocabularySettings titleId="settings-vocabulary-title" onOpenAmbience={onOpenAmbience} />;
    }
    render(
      <ReaderProvider><HistoryProvider><Harness /></HistoryProvider></ReaderProvider>,
    );
    await waitFor(() => expect(reader.getReaderState().preferencesReady).toBe(true));

    // Cloze typing switch.
    const clozeSwitch = screen.getByRole('button', { name: 'Type the answer on cloze cards' });
    expect(clozeSwitch).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(clozeSwitch);
    expect(clozeSwitch).toHaveAttribute('aria-pressed', 'true');

    // Segmented tier control (R14).
    const group = screen.getByRole('group', { name: 'Suggest glosses for words above' });
    fireEvent.click(within(group).getByRole('button', { name: 'TOEFL' }));
    expect(reader.getReaderState().preferences.vocabulary?.suggestGlosses).toBe(true);
    expect(reader.getReaderState().preferences.vocabulary?.glossTier).toBe('toefl');

    fireEvent.click(within(group).getByRole('button', { name: 'Off' }));
    expect(reader.getReaderState().preferences.vocabulary?.suggestGlosses).toBe(false);
    expect(reader.getReaderState().preferences.vocabulary?.glossTier).toBe('toefl');

    // Ambience link button.
    fireEvent.click(screen.getByRole('button', { name: 'Open Ambience' }));
    expect(onOpenAmbience).toHaveBeenCalledOnce();

    // Sliders keep easyFrom > comfortableFrom.
    const comfortable = screen.getByLabelText('Comfortable from');
    const easy = screen.getByLabelText('Easy from');
    fireEvent.change(comfortable, { target: { value: '99' } });
    expect(reader.getReaderState().preferences.vocabulary?.comfortableFrom).toBe(99);
    expect(reader.getReaderState().preferences.vocabulary?.easyFrom).toBe(100);
    fireEvent.change(easy, { target: { value: '95' } });
    expect(reader.getReaderState().preferences.vocabulary?.easyFrom).toBe(95);
    expect(reader.getReaderState().preferences.vocabulary?.comfortableFrom).toBe(94);

    // Persists to IndexedDB.
    await waitFor(async () => {
      const saved = await readerStorage.readPreferences();
      expect(saved?.vocabulary?.clozeTyping).toBe(true);
      expect(saved?.vocabulary?.glossTier).toBe('toefl');
    });
  });

  it('imports a 1,000-line file with 37 invalid lines, exports and clears with confirm', async () => {
    const downloadSpy = vi.spyOn(download, 'downloadFile').mockImplementation(() => {});
    await markKnown('robust', 'reader');

    render(
      <ReaderProvider><HistoryProvider>
        <VocabularySettings titleId="settings-vocabulary-title" onOpenAmbience={() => {}} />
      </HistoryProvider></ReaderProvider>,
    );
    expect(await screen.findByText('1 known word')).toBeVisible();

    // Build 1,000 lines: 963 valid Latin words + 37 invalid lines (numbers / symbols / CJK).
    const lines: string[] = [];
    for (let i = 0; i < 963; i++) {
      const a = String.fromCharCode(97 + (i % 26));
      const b = String.fromCharCode(97 + (Math.floor(i / 26) % 26));
      const c = String.fromCharCode(97 + (Math.floor(i / 676) % 26));
      lines.push(`word${a}${b}${c}`);
    }
    for (let i = 0; i < 37; i++) lines.push(`12345_${i}`);

    const fileInput = screen.getByLabelText('Import list…') as HTMLInputElement;
    const file = new File([lines.join('\n')], 'known.txt', { type: 'text/plain' });
    Object.defineProperty(file, 'text', { value: async () => lines.join('\n') });
    fireEvent.change(fileInput, { target: { files: [file] } });

    const dialog = await screen.findByRole('dialog', { name: 'Import known words' });
    expect(within(dialog).getByText('963 words, 37 not recognised')).toBeVisible();
    expect(within(dialog).getByText('963 are new to your list')).toBeVisible();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Add 963 words' }));
    await waitFor(() => expect(screen.getByText('964 known words')).toBeVisible());

    // Export.
    fireEvent.click(screen.getByRole('button', { name: 'Export' }));
    expect(downloadSpy).toHaveBeenCalledWith('lexipdf-known-words.txt', expect.stringContaining('robust'), 'text/plain;charset=utf-8');

    // Clear with confirm dialog.
    fireEvent.click(screen.getByRole('button', { name: 'Clear…' }));
    const confirm = await screen.findByRole('dialog', { name: 'Clear known words?' });
    fireEvent.click(within(confirm).getByRole('button', { name: 'Clear' }));
    await waitFor(() => expect(screen.getByText(/No known words yet/)).toBeVisible());
  });
});
