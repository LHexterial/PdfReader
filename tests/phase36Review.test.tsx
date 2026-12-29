// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { readFileSync } from 'node:fs';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { BlockList } from '../src/components/notebook/BlockList';
import { visible } from '../src/core/notebook/model';
import { book, restoreNotebook } from '../src/core/notebook/storage';
import { figureRules, plateExamples } from '../src/core/plates/instructions';
import { readPlate } from '../src/core/plates/schema';
import { applyWorkspaceSync, createWorkspaceBackup, parseWorkspaceBackup, restoreWorkspaceBackup } from '../src/core/storage/backup';
import { getDatabase } from '../src/core/storage/db';
import { parseSyncSnapshot, serializeSyncSnapshot } from '../src/core/sync/types';

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

// Phase 35 kept these three types as source text, because it couldn't draw them.
it.each(['backup', 'sync'])('draws study plates kept by Phase 35 from its %s, offline, and leaves the record as it was', async mode => {
  const fetcher = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline'));
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(380);
  await restoreNotebook([], true);
  await (await getDatabase()).clear('documents');
  const input = readFileSync('design/phase36/evidence/WP7/1902e0ec' + (mode === 'sync' ? '-sync' : '') + '.json', 'utf8');
  if (mode === 'sync') await applyWorkspaceSync(parseSyncSnapshot(input), Date.now());
  else await restoreWorkspaceBackup(parseWorkspaceBackup(input), 'replace');
  const expected = JSON.parse(input).data;
  const same = async () => {
    const backup = await createWorkspaceBackup();
    for (const { data } of [backup, parseSyncSnapshot(serializeSyncSnapshot(backup))]) {
      expect(data.documents).toEqual(expected.documents);
      expect(data.notebookPages).toEqual(expected.notebookPages);
    }
  };
  await same();
  const jump = vi.fn(), changed = vi.fn();
  render(<BlockList items={book.getSnapshot().pages.flatMap(page => visible(page))}
    onChange={changed} onType={changed} onFocus={vi.fn()} onJump={jump} />);
  const map = within(await screen.findByRole('figure', { name: 'What drives recall' }));
  fireEvent.click(await map.findByRole('button', { name: 'Pauses' }));
  expect(map.getByText(/Pauses raise recall\./)).toBeVisible();
  fireEvent.click(map.getAllByRole('button', { name: 'p. 5' })[0]);
  expect(jump).toHaveBeenCalledWith(expect.objectContaining({ documentId: 'legacy', page: 5 }));
  expect(screen.getByRole('list', { name: 'The study' }).children).toHaveLength(2);
  expect(screen.getByRole('cell', { name: 'Not reported' })).toBeVisible();
  // Reading aids work without a service. Nothing that needs one is offered.
  const word = screen.getByRole('button', { name: 'Pauses', pressed: true });
  fireEvent.click(word);
  expect(word).toHaveAttribute('aria-pressed', 'false');
  expect(screen.queryByRole('button', { name: 'note' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Guess first' }));
  fireEvent.click(screen.getByRole('button', { name: 'Show the answer' }));
  expect(screen.queryByRole('button', { name: 'Ask for a corrected plate' })).toBeNull();
  await same();
  expect(changed).not.toHaveBeenCalled();
  expect(fetcher).not.toHaveBeenCalled();
});

it('shows the model one whole example of each study plate, with a stated and an inferred link', () => {
  const sources = [{ page: 5 }, { page: 9 }];
  for (const type of ['concept', 'timeline', 'compare'] as const) {
    const source = JSON.stringify(plateExamples[type]);
    expect(figureRules).toContain(source);
    expect(readPlate(source, sources).plate).toMatchObject({ type });
  }
  expect(readPlate(JSON.stringify(plateExamples.concept), sources).plate).toMatchObject({ edges: [{ dashed: false }, { dashed: true }] });
  expect(figureRules).toContain('chart (line, bar, scatter, area), flow');
});
