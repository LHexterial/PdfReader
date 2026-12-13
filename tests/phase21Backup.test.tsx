// @vitest-environment jsdom

import 'fake-indexeddb/auto';
import { readFileSync } from 'node:fs';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { WorkspaceBackupContent } from '../src/components/layout/WorkspaceBackupModal';
import * as backup from '../src/core/storage/backup';
import { defaultSyncSettings, syncStorage } from '../src/core/storage/db';
import type { SyncResult } from '../src/types';

vi.mock('../src/store/useReaderStore', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/store/useReaderStore')>(),
  useReaderStore: () => ({ flushProgress: async () => undefined }),
}));

const summary = {
  documents: 0, annotations: 0, vocab: 0, bookmarks: 0,
};

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
}

function expectPlate(name: 'Cloud sync' | 'Local backup') {
  const panel = screen.getByRole('tabpanel', { name });
  // One plate per tab, beside the tab's opening text rather than above it.
  const lead = panel.querySelector('.translation-setting-section > .backup-lead')!;
  const plate = lead.querySelector(':scope > .backup-plate')!;
  expect(panel.querySelectorAll('.backup-plate')).toHaveLength(1);
  expect(lead.firstElementChild).toHaveClass('backup-lead-text');
  expect(lead.lastElementChild).toBe(plate);
  return plate;
}

function expectDrawing(plate: Element, name: string, still: boolean) {
  const drawing = plate.querySelector(`[data-ornament="${name}"]`)!;
  expect(plate.querySelectorAll('[data-ornament]')).toHaveLength(1);
  expect(drawing).toHaveAttribute('aria-hidden', 'true');
  expect(drawing.hasAttribute('data-still')).toBe(still);
  return drawing;
}

function previewSnapshot() {
  const snapshot = JSON.stringify({
    format: 'lexipdf-workspace-backup', version: 1, appVersion: '0.11.0',
    exportedAt: 1, includesApiKey: false,
    data: { documents: [], annotations: [], vocab: [], bookmarks: [] },
  });
  const file = new File([snapshot], 'snapshot.lexipdf.json', { type: 'application/json' });
  Object.defineProperty(file, 'text', { value: async () => snapshot });
  fireEvent.change(screen.getByLabelText(/Choose \.lexipdf\.json file/), { target: { files: [file] } });
  return screen.findByRole('button', { name: 'Restore workspace' });
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('Phase 21 backup and sync plates', () => {
  it('reuses one Cloud plate from provider off through idle and manual sync', async () => {
    await syncStorage.writeSettings(defaultSyncSettings);
    const sync = deferred<SyncResult>();
    const onSync = vi.fn(() => sync.promise);
    render(<WorkspaceBackupContent onClose={vi.fn()} onRestored={vi.fn()} onSync={onSync} syncing={false} />);

    const provider = await screen.findByLabelText('Sync provider');
    const plate = expectPlate('Cloud sync');
    expectDrawing(plate, 'spot-local', true);
    expect(screen.getByText('Sync is off. Your workspace stays on this device.')).toBeVisible();

    fireEvent.change(provider, { target: { value: 'webdav' } });
    expect(expectPlate('Cloud sync')).toBe(plate);
    expectDrawing(plate, 'spot-sync', true);
    expect(screen.queryByText('Sync is off. Your workspace stays on this device.')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Sync now' }));
    expect(expectPlate('Cloud sync')).toBe(plate);
    expectDrawing(plate, 'loop-sync', false);
    expect(document.querySelector('.sync-loop')).toBeNull();
    await waitFor(() => expect(onSync).toHaveBeenCalledOnce());
    await act(async () => sync.resolve({ ...summary, direction: 'merged', syncedAt: 2 }));
    expect(await screen.findByText('Sync completed.')).toBeVisible();
    expect(expectPlate('Cloud sync')).toBe(plate);
    expectDrawing(plate, 'spot-sync', true);
  });

  it('uses the loop when sync is already running outside the pane', async () => {
    await syncStorage.writeSettings(defaultSyncSettings);
    const props = { onClose: vi.fn(), onRestored: vi.fn(), onSync: vi.fn() };
    const { rerender } = render(<WorkspaceBackupContent {...props} syncing />);
    const plate = expectPlate('Cloud sync');
    expectDrawing(plate, 'loop-sync', false);
    expect(screen.queryByText('Sync is off. Your workspace stays on this device.')).toBeNull();

    rerender(<WorkspaceBackupContent {...props} syncing={false} />);
    await screen.findByLabelText('Sync provider');
    expectDrawing(plate, 'spot-local', true);
  });

  it('plays the settle only after restore success and resets it when leaving the tab', async () => {
    const restore = vi.spyOn(backup, 'restoreWorkspaceBackup');
    restore.mockRejectedValueOnce(new Error('Test failure'));
    const success = deferred<Awaited<ReturnType<typeof backup.restoreWorkspaceBackup>>>();
    restore.mockReturnValueOnce(success.promise);
    const restoreSummary = { ...summary, settingsApplied: false };
    restore.mockResolvedValueOnce(restoreSummary);
    const onRestored = vi.fn(async () => undefined);
    render(<WorkspaceBackupContent onClose={vi.fn()} onRestored={onRestored} onSync={vi.fn()} syncing={false} />);

    fireEvent.click(screen.getByRole('tab', { name: 'Local backup' }));
    const plate = expectPlate('Local backup');
    expectDrawing(plate, 'spot-backup', true);

    fireEvent.click(await previewSnapshot());
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not restore workspace backup.');
    expect(onRestored).not.toHaveBeenCalled();
    expectDrawing(plate, 'spot-backup', true);

    fireEvent.click(screen.getByRole('button', { name: 'Restore workspace' }));
    await waitFor(() => expect(restore).toHaveBeenCalledTimes(2));
    expectDrawing(plate, 'spot-backup', true);
    await act(async () => success.resolve(restoreSummary));
    expect(await screen.findByText(/Restored 0 notes/)).toBeVisible();
    const settled = expectDrawing(plate, 'papers-settle', false);
    expect(onRestored).toHaveBeenCalledOnce();

    fireEvent.click(screen.getByRole('tab', { name: 'Local backup' }));
    expect(expectDrawing(plate, 'papers-settle', false)).toBe(settled);
    const restoreAgain = await previewSnapshot();
    expect(expectDrawing(plate, 'papers-settle', false)).toBe(settled);
    fireEvent.click(restoreAgain);
    await screen.findByText(/Restored 0 notes/);
    expect(expectDrawing(plate, 'papers-settle', false)).not.toBe(settled);

    fireEvent.keyDown(screen.getByRole('tab', { name: 'Local backup' }), { key: 'Home' });
    expectPlate('Cloud sync');
    fireEvent.click(screen.getByRole('tab', { name: 'Local backup' }));
    expect(expectPlate('Local backup')).toBe(plate);
    expectDrawing(plate, 'spot-backup', true);
  });

  it('removes the inline loop style', () => {
    const css = readFileSync('src/components/ornaments/ornaments.css', 'utf8');
    expect(css).not.toContain('.sync-loop');
  });
});
