// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { SheetPane } from '../src/components/sheet/SheetPane';
import NotebookPane from '../src/components/notebook/NotebookPane';
import { book, flushNotebook, restoreNotebook } from '../src/core/notebook/storage';
import { textBlock, visible } from '../src/core/notebook/model';
import { readPlate } from '../src/core/plates/schema';
import { editLink } from '../src/core/plates/editLink';
import { platesIn } from '../src/core/sheet/fences';
import { getDatabase } from '../src/core/storage/db';
import { createWorkspaceBackup, parseWorkspaceBackup, restoreWorkspaceBackup } from '../src/core/storage/backup';
import { sheetSession } from '../src/store/sheetSession';

const state = vi.hoisted(() => ({ doc: 'paper', selection: undefined as object | undefined, jump: vi.fn() }));
vi.mock('../src/store/useReaderStore', async original => ({ ...await original<object>(),
  useReaderActions: () => ({ getOpenedDocument: () => ({ docMeta: { id: state.doc, name: 'Study.pdf' } }),
    getReaderState: () => ({ tabs: [] }), goToPage: state.jump }),
  useReaderSelector: () => ({ kind: 'leaf', id: 'win' }),
}));
vi.mock('../src/store/useAnnotationStore', () => ({
  useAnnotationStore: () => ({ documentId: 'paper', annotations: [] }), useAnnotationActions: () => ({}),
}));
vi.mock('../src/store/useVocabStore', () => ({ useVocabStore: () => ({ entries: [] }), useVocabActions: () => ({}) }));
vi.mock('../src/store/useTranslationStore', () => {
  const actions = () => ({ chats: new Map(), getSnapshot: () => ({ activeSelection: state.selection }) });
  return { useTranslationState: () => ({ settings: { ai: { enabled: false } } }),
    useTranslationActions: actions, useOptionalTranslationActions: actions };
});
vi.mock('../src/store/useHistoryStore', () => ({ useOptionalHistoryActions: () => undefined }));

const edge = { from: 'a', to: 'b', label: 'supports', dashed: true };
const map = { v: 1, type: 'concept', title: 'Ideas', nodes: [{ id: 'a', label: 'Rest' }, { id: 'b', label: 'Recall' }], edges: [edge] };
const fence = (value: unknown) => '```plate\n' + JSON.stringify(value) + '\n```';
const rect = { x: .1, y: .2, width: .6, height: .02 };
const passage = { quote: 'Rest improves recall.', documentId: 'paper', name: 'Study.pdf', page: 3, rect };
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

it('cites only the chosen parallel link in the chosen fence and rejects another paper', () => {
  const other = { ...edge, label: 'predicts', cites: ['s1'] };
  const text = fence(map) + '\n\nMiddle\n\n' + fence({ ...map, edges: [other, edge] });
  const b = textBlock(text);
  const changed = editLink(b, 1, 1, passage);
  if (typeof changed === 'string') throw Error(changed);
  expect(changed.text.startsWith(fence(map) + '\n\nMiddle\n\n')).toBe(true);
  const parsed = readPlate(platesIn(changed.text)[1].source, changed.anchors).plate;
  expect(parsed).toMatchObject({ edges: [{ label: 'predicts', dashed: true }, { label: 'supports', dashed: false }] });
  expect(editLink({ ...b, ...changed }, 1, 0, passage)).toMatchObject({ anchors: [passage] });
  expect(editLink({ ...b, ...changed }, 1, 0, { ...passage, documentId: 'elsewhere' })).toBe('selectPassage');
  expect(editLink({ ...b, origin: 'another' }, 1, 0, passage)).toBe('selectPassage');
  expect(editLink({ ...b, anchors: Array.from({ length: 64 }, (_, i) => ({ ...passage, page: i + 10 })) }, 1, 0, passage)).toBe('linkLimit');
  expect(b.text).toBe(text);
});

it('leaves the other links and prose as they were when a second passage of the same page is added', () => {
  const second = { ...passage, quote: 'Sleep helps too.' };
  const cited = (value: { edges: object[] }, anchors: object[]) => ({ ...textBlock(fence(value)), anchors: anchors as never });
  // Kept plates cite by page. That stays one passage while another one joins it on the page.
  const paged = { ...map, edges: [{ ...edge, label: 'predicts', cites: ['p. 3'] }, edge] };
  for (const tail of ['', '\n\nAs shown [s1, s2] and [s2].']) {
    const b = cited(paged, [passage]);
    const changed = editLink({ ...b, text: b.text + tail }, 0, 1, second);
    if (typeof changed === 'string') throw Error(changed);
    expect(changed.anchors).toEqual([passage, second]);
    expect(readPlate(platesIn(changed.text)[0].source, changed.anchors).plate).toMatchObject({
      edges: [{ dashed: false, cites: [0] }, { dashed: false, cites: [1] }] });
    // [s2] named nothing before, so it must not become a citation of the new passage.
    if (tail) expect(changed.text.endsWith('\n\nAs shown [s1] and.')).toBe(true);
  }
  // A page two passages share was no evidence before, and isn't now.
  const vague = editLink(cited(paged, [passage, { ...passage, quote: 'Other.' }]), 0, 1, second);
  expect(typeof vague !== 'string' && readPlate(platesIn(vague.text)[0].source, vague.anchors).plate).toMatchObject({
    edges: [{ dashed: true }, { dashed: false }] });
});

it('keeps a source written over several lines that way', () => {
  const b = textBlock('Before\n\n```plate\n' + JSON.stringify(map, null, 2) + '\n```');
  const changed = editLink(b, 0, 0, null);
  expect(typeof changed !== 'string' && changed.text).toContain('\n  "title": "Ideas",\n');
});

it('edits on a real sheet, undoes and redoes, keeps the passage, restores the notebook and undoes removal', async () => {
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(420);
  const fetcher = vi.spyOn(globalThis, 'fetch').mockRejectedValue(Error('offline'));
  const db = await getDatabase();
  await db.put('documents', { id: 'paper', name: 'Study.pdf', numPages: 5, lastPage: 3, lastOpenedAt: 1, size: 123 });
  const session = sheetSession('paper');
  await session.load(true);
  session.edit([textBlock(fence(map))]);
  const row = () => visible(session.current()!)[0];
  const undo = (shiftKey = false) => fireEvent.keyDown(document.activeElement!, { key: 'z', ctrlKey: true, shiftKey });
  const button = (name: string) => screen.getByRole('button', { name });
  const node = () => screen.findByRole('button', { name: 'Rest' });
  const pane = render(<SheetPane documentId="paper" />);
  fireEvent.click(await node());
  // Two links offer the same buttons, so each names its own.
  expect(button('Remove link')).toHaveAccessibleDescription('Rest supports → Recall Inferred');
  fireEvent.click(button('Cite selection'));
  expect(screen.getByText('Select a passage in this paper first.')).toBeVisible();
  state.selection = { copyText: passage.quote, cleanedText: 'raw', pageNumber: 3, normalizedRects: [rect] };
  state.doc = 'elsewhere';
  fireEvent.click(button('Cite selection'));
  expect(row().anchors).toBeUndefined();
  state.doc = 'paper';
  fireEvent.click(button('Cite selection'));
  expect(row()).toMatchObject({ anchors: [passage], author: 'reader' });
  expect(pane.container.querySelector('.plate-edge')).not.toHaveAttribute('data-dashed');
  expect(screen.getByText(passage.quote)).toBeVisible();
  undo();
  expect(row().text).toBe(fence(map));
  expect(row().anchors).toBeUndefined();
  undo(true);
  expect(row().anchors).toMatchObject([passage]);
  await act(() => session.keep());
  expect(screen.queryByRole('button', { name: 'Remove link' })).toBeNull();
  pane.unmount();
  const backup = await createWorkspaceBackup();
  await restoreNotebook([], true);
  await restoreWorkspaceBackup(parseWorkspaceBackup(JSON.stringify(backup)));
  const page = () => book.getSnapshot().pages[0];
  const notebook = render(<NotebookPane id={page().id} />);
  fireEvent.click(await node());
  const panel = within(screen.getByRole('region', { name: 'Rest' }));
  expect(panel.getByText(passage.quote)).toBeVisible();
  fireEvent.click(notebook.container.querySelector('.plate-link-hit')!);
  expect(state.jump).toHaveBeenCalledWith(3, rect, true);
  fireEvent.click(button('Remove link'));
  expect(notebook.container.querySelector('.plate-edge')).toBeNull();
  expect(visible(page())[0].anchors).toEqual([]);
  undo();
  expect(visible(page())[0].anchors).toMatchObject([passage]);
  expect(notebook.container.querySelector('.plate-link-hit')).not.toBeNull();
  undo(true);
  expect(notebook.container.querySelector('.plate-edge')).toBeNull();
  await act(flushNotebook);
  expect(visible((await db.get('notebookPages', page().id))!)[0].text).toContain('"edges":[]');
  expect(fetcher).not.toHaveBeenCalled();
});
