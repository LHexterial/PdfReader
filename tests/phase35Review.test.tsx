// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { readFileSync } from 'node:fs';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { BlockList } from '../src/components/notebook/BlockList';
import { visible } from '../src/core/notebook/model';
import { book, restoreNotebook } from '../src/core/notebook/storage';
import { applyWorkspaceSync, createWorkspaceBackup, parseWorkspaceBackup, restoreWorkspaceBackup } from '../src/core/storage/backup';
import { getDatabase } from '../src/core/storage/db';
import { parseSyncSnapshot, serializeSyncSnapshot } from '../src/core/sync/types';

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

for (const version of ['v0.19.0', '7ecb1662']) {
  it.each(['backup', 'sync'])('reads ' + version + ' %s offline and preserves the original notebook text', async mode => {
    const fetcher = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline'));
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(380);
    await restoreNotebook([], true);
    await (await getDatabase()).clear('documents');
    const input = readFileSync('design/phase35/evidence/WP6/' + version + (mode === 'sync' ? '-sync' : '') + '.json', 'utf8');
    if (mode === 'sync') await applyWorkspaceSync(parseSyncSnapshot(input), Date.now());
    else await restoreWorkspaceBackup(parseWorkspaceBackup(input), 'replace');

    const backup = await createWorkspaceBackup();
    const expected = JSON.parse(input).data;
    for (const { data } of [backup, parseSyncSnapshot(serializeSyncSnapshot(backup))]) {
      expect(data.documents).toEqual(expected.documents);
      expect(data.notebookPages).toEqual(expected.notebookPages);
    }
    const pages = book.getSnapshot().pages;
    const jump = vi.fn();
    const { container } = render(<BlockList items={pages.flatMap(page => visible(page))}
      onChange={vi.fn()} onType={vi.fn()} onFocus={vi.fn()} onJump={jump} />);
    if (version === 'v0.19.0') {
      expect(pages).toHaveLength(0);
      expect(container.querySelector('.plate, .plate-tools')).toBeNull();
    } else {
      const first = await screen.findByRole('button', { name: 'Read, p. 5' });
      fireEvent.keyDown(first, { key: 'Enter' });
      expect(jump).toHaveBeenCalledWith(expect.objectContaining({ documentId: 'legacy', page: 5 }));
      expect(await screen.findByRole('img', { name: 'Circle' })).toBeVisible();
      expect(container.querySelectorAll('.plate-edge')).toHaveLength(2);
      expect(screen.getAllByRole('button', { name: 'Larger' })).toHaveLength(3);
      expect(screen.queryByText('Ask for a corrected plate')).toBeNull();
    }
    expect(fetcher).not.toHaveBeenCalled();
  });
}
