// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { useState } from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { ToastHost } from '../src/components/layout/ToastHost';
import { CollectionTabs } from '../src/components/library/CollectionTabs';
import * as tabs from '../src/components/library/CollectionTabs';
import LibraryView from '../src/components/library/LibraryView';
import { CollectionsPopover } from '../src/components/library/CollectionsPopover';
import { rename } from '../src/core/library/collections';
import { createWorkspaceBackup, parseWorkspaceBackup, restoreWorkspaceBackup } from '../src/core/storage/backup';
import { collectionsStorage, readerStorage } from '../src/core/storage/db';
import { HistoryProvider } from '../src/store/useHistoryStore';
import { loadCollections, useCollections } from '../src/store/useLibrary';
import { ReaderProvider, useReaderSelector } from '../src/store/useReaderStore';

const id = (index: number) => 'c_' + String(index).padStart(10, '0');
const group = (order: number) => ({ id: id(order), name: 'Group ' + order, order, createdAt: 1, updatedAt: 1 });
const doc = (order: number, groups: number[]) => ({ id: 'doc' + order, name: 'Paper ' + order, size: 1,
  numPages: 2, lastPage: 1, lastOpenedAt: order + 1, collections: groups.map(id) });

afterEach(cleanup);

async function setup(size = 4, memberships = [[1], [1, 2], [1, 2, 3]]) {
  const groups = Array.from({ length: size }, (_, i) => group(i + 1));
  await collectionsStorage.put(Object.fromEntries(groups.reverse().map(c => [c.id, c])));
  await loadCollections();
  await readerStorage.replaceDocuments(memberships.map((ids, i) => doc(i, ids)));
  const onDropCards = vi.fn();
  function Library() {
    const { collections } = useCollections();
    const docs = useReaderSelector(s => s.recents);
    const [current, onSelect] = useState('all');
    const [anchor, show] = useState<HTMLElement>();
    return <div className="library-view">
      <CollectionTabs {...{ current, onSelect, collections, onDropCards }} counts={{ all: docs.length }} />
      <button onClick={event => show(event.currentTarget)}>Assign</button>
      {anchor && <CollectionsPopover anchor={anchor} documentIds={docs.map(d => d.id)} onClose={() => show(undefined)} />}
      <ToastHost />
    </div>;
  }
  render(<HistoryProvider><ReaderProvider><Library /></ReaderProvider></HistoryProvider>);
  await screen.findByRole('tab', { name: 'All, ' + memberships.length + ' documents' });
  return onDropCards;
}

const tab = (name: string) => screen.getByRole('tab', { name: new RegExp('^' + name + ',') });
const box = (name: string) => screen.getByRole<HTMLInputElement>('checkbox', { name });
const button = (name: string) => screen.getByRole('button', { name });
const item = (name: string) => screen.getByRole('menuitem', { name });
const key = (el: HTMLElement, key: string, altKey = false) => fireEvent.keyDown(el, { key, altKey });
const names = () => screen.getAllByRole('tab').slice(2).map(el => el.querySelector('.index-tab-label')?.textContent);
function enter(value: string, action = 'Enter') {
  const input = screen.getByRole('textbox', { name: 'New collection name' });
  fireEvent.change(input, { target: { value } });
  if (action === 'blur') fireEvent.blur(input);
  else key(input, action);
}

it('creates on Enter or blur, cancels on Escape, and roves with arrows, Home and End', async () => {
  await setup(0);
  fireEvent.click(button('New collection'));
  enter('   ', 'blur');
  expect(screen.queryByRole('textbox')).toBeNull();
  fireEvent.click(button('New collection'));
  enter('Cancel me', 'Escape');
  expect(screen.queryByRole('textbox')).toBeNull();
  fireEvent.click(button('New collection'));
  enter('  First ');
  await waitFor(() => expect(tab('First')).toHaveAttribute('aria-selected', 'true'));
  fireEvent.click(button('New collection'));
  enter('Next', 'blur');
  await waitFor(() => expect(tab('Next')).toHaveAttribute('tabindex', '0'));
  for (const [from, action, to] of [['Next', 'ArrowRight', 'All'], ['All', 'End', 'Next'],
    ['Next', 'Home', 'All'], ['All', 'ArrowLeft', 'Next']]) {
    key(tab(from), action);
    expect(tab(to)).toHaveFocus();
    expect(tab(to)).toHaveAttribute('aria-selected', 'true');
  }
  expect(names()).toEqual(['First', 'Next']);
});

it('renames and reorders via menu and shortcuts, confirms deletion and restores the exact position with Undo', async () => {
  await setup(3);
  const before = await readerStorage.listDocuments();
  fireEvent.click(tab('Group 1'));
  fireEvent.contextMenu(tab('Group 1'));
  expect(item('Move left')).toBeDisabled();
  fireEvent.click(item('Rename'));
  expect(screen.getByRole('textbox')).toHaveValue('Group 1');
  enter('Draft');
  await screen.findByText('Draft');
  key(tab('Draft'), 'F2');
  enter('Final', 'blur');
  await screen.findByText('Final');
  key(tab('Final'), 'ContextMenu');
  fireEvent.click(item('Move right'));
  await waitFor(() => expect(names()[1]).toBe('Final'));
  key(tab('Final'), 'ArrowRight', true);
  await waitFor(() => expect(names()[2]).toBe('Final'));
  fireEvent.keyDown(tab('Final'), { key: 'F10', shiftKey: true });
  expect(item('Move right')).toBeDisabled();
  fireEvent.click(item('Move left'));
  await waitFor(() => expect(names()[1]).toBe('Final'));
  key(tab('Final'), 'ArrowLeft', true);
  await waitFor(() => expect(names()[0]).toBe('Final'));
  key(tab('Final'), 'ArrowRight', true);
  await waitFor(() => expect(names()[1]).toBe('Final'));
  key(tab('Final'), 'Delete');
  fireEvent.click(button('Cancel'));
  fireEvent.click(button('More for Final'));
  fireEvent.click(item('Delete collection…'));
  expect(screen.getByRole('dialog', { name: 'Delete “Final”?' })).toHaveTextContent('The documents in it stay in the library.');
  fireEvent.click(button('Delete'));
  await waitFor(() => expect(names()).toEqual(['Group 2', 'Group 3']));
  await waitFor(() => expect(tab('All')).toHaveAttribute('aria-selected', 'true'));
  expect(await readerStorage.listDocuments()).toEqual(before);
  fireEvent.click(button('Undo'));
  await waitFor(() => expect(names()).toEqual(['Group 2', 'Final', 'Group 3']));
  expect((await collectionsStorage.get())[id(1)]).toMatchObject({ order: 1, name: 'Final' });
});

it('accepts only eligible card drags, including the library dataset fallback', async () => {
  const drop = await setup();
  const target = tab('Group 2');
  const view = target.closest<HTMLElement>('.library-view')!;
  const mime = 'application/x-lexipdf-library-cards';
  const dataTransfer = { types: [mime], getData: vi.fn(() => '["doc0","doc1"]'), dropEffect: 'none' };
  view.dataset.draggingCards = 'doc0,doc1';
  expect(fireEvent.dragOver(target, { dataTransfer })).toBe(false);
  expect(dataTransfer.dropEffect).toBe('copy');
  expect(target).toHaveAttribute('data-drop', 'valid');
  expect(target).toHaveAttribute('aria-dropeffect', 'copy');
  delete view.dataset.draggingCards;
  fireEvent.drop(target, { dataTransfer });
  view.dataset.draggingCards = 'doc0,doc1';
  expect(drop).toHaveBeenCalledWith(id(2), ['doc0', 'doc1']);
  expect(target).not.toHaveAttribute('aria-dropeffect');
  for (const el of [tab('All'), tab('Pinned'), tab('Group 1')]) {
    expect(fireEvent.dragOver(el, { dataTransfer })).toBe(true);
    expect(el).not.toHaveAttribute('data-drop');
  }
  dataTransfer.types = ['Files', mime];
  expect(fireEvent.dragOver(target, { dataTransfer })).toBe(true);
  fireEvent.drop(target, { dataTransfer });
  expect(target).not.toHaveAttribute('data-drop');
  expect(drop).toHaveBeenCalledTimes(1);
  dataTransfer.types = [];
  dataTransfer.getData.mockReturnValue('');
  view.dataset.draggingCards = 'doc0';
  fireEvent.dragOver(target, { dataTransfer });
  fireEvent.drop(target, { dataTransfer });
  expect(drop).toHaveBeenLastCalledWith(id(2), ['doc0']);
});

it('adds mixed memberships, removes checked ones and assigns a new collection to all three documents', async () => {
  await setup();
  fireEvent.click(button('Assign'));
  expect(screen.getByRole('dialog')).toHaveAccessibleName('Collections for 3 documents');
  expect(box('Group 1')).toBeChecked();
  expect(box('Group 1').indeterminate).toBe(false);
  expect(box('Group 2')).not.toBeChecked();
  expect(box('Group 2').indeterminate).toBe(true);
  expect(box('Group 3').indeterminate).toBe(true);
  expect(box('Group 4')).not.toBeChecked();
  expect(box('Group 4').indeterminate).toBe(false);
  fireEvent.click(box('Group 2'));
  expect(box('Group 2')).toBeChecked();
  expect(box('Group 2').indeterminate).toBe(false);
  fireEvent.click(box('Group 2'));
  expect(box('Group 2')).not.toBeChecked();
  expect(box('Group 2').indeterminate).toBe(false);
  fireEvent.click(screen.getByText('New collection'));
  enter('  Group 2 ');
  expect(await screen.findByRole('alert')).toHaveTextContent('There is already a collection called “Group 2”');
  enter('Shared');
  await waitFor(() => expect(box('Shared')).toBeChecked());
  expect(tab('Shared')).toBeVisible();
  const created = Object.values(await collectionsStorage.get()).find(c => c.name === 'Shared')!;
  await waitFor(async () => {
    const docs = await readerStorage.listDocuments();
    expect(docs.every(d => d.collections?.includes(created.id) && !d.collections.includes(id(2)))).toBe(true);
    expect(new Set(docs.map(d => d.collectionsUpdatedAt)).size).toBe(1);
  });
  key(box('Shared'), 'Escape');
  expect(button('Assign')).toHaveFocus();
  expect(screen.queryByRole('dialog')).toBeNull();
});

it('labels a single document and restores focus on outside dismissal', async () => {
  await setup(1, [[1]]);
  fireEvent.click(button('Assign'));
  expect(screen.getByRole('dialog')).toHaveAccessibleName('Collections for Paper 0');
  fireEvent.click(document.body);
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(button('Assign')).toHaveFocus();
});

it('shows trimmed duplicate names and the collection limit inline', async () => {
  await setup(32);
  key(tab('Group 2'), 'F2');
  enter('  gROUP 1  ');
  expect(await screen.findByRole('alert')).toHaveTextContent('There is already a collection called “gROUP 1”');
  key(screen.getByRole('textbox'), 'Escape');
  fireEvent.click(button('New collection'));
  enter('Overflow');
  expect(await screen.findByRole('alert')).toHaveTextContent('You can have up to 32 collections');
});

it('rejects the entire batch at the document cap, including inline creation', async () => {
  await setup(13, [Array.from({ length: 12 }, (_, i) => i + 1), [], [13]]);
  const before = await readerStorage.listDocuments();
  fireEvent.click(button('Assign'));
  fireEvent.click(box('Group 13'));
  expect(screen.getByRole('alert')).toHaveTextContent('A document can be in up to 12 collections');
  expect(box('Group 13').indeterminate).toBe(true);
  fireEvent.click(screen.getByText('New collection'));
  enter('Overflow');
  expect(screen.getByRole('alert')).toHaveTextContent('A document can be in up to 12 collections');
  expect(await readerStorage.listDocuments()).toEqual(before);
  expect(Object.keys(await collectionsStorage.get())).toHaveLength(13);
});

it('merges profile A into B by updatedAt per id, preserving both independent collections (R13)', async () => {
  const base = { [id(1)]: group(1), [id(2)]: group(2) };
  async function profile(name: string, own: number, first: number, second: number) {
    const one = rename(base, id(1), name + ' first', first);
    if (!one.ok) throw Error(one.error);
    const two = rename(one.map, id(2), name + ' second', second);
    if (!two.ok) throw Error(two.error);
    await collectionsStorage.put({ ...two.map, [id(own)]: group(own) });
  }
  await profile('A', 3, 10, 40);
  const backup = parseWorkspaceBackup(JSON.stringify(await createWorkspaceBackup()));
  await profile('B', 4, 30, 20);
  await restoreWorkspaceBackup(backup, 'merge');
  expect(await collectionsStorage.get()).toEqual({
    [id(1)]: { ...group(1), name: 'B first', updatedAt: 30 },
    [id(2)]: { ...group(2), name: 'A second', updatedAt: 40 },
    [id(3)]: group(3), [id(4)]: group(4),
  });
});

it('keeps only tabs in the strip, followed by add and one live collection menu', async () => {
  await setup(2);
  const list = screen.getByRole('tablist');
  const add = button('New collection');
  expect([...list.children]).toEqual(screen.getAllByRole('tab'));
  expect(list.nextElementSibling).toBe(add);
  expect(add.nextElementSibling).toBeNull();
  fireEvent.click(tab('Group 2'));
  expect(tab('All')).not.toHaveAttribute('aria-controls');
  expect(tab('Group 2')).toHaveAttribute('aria-controls', 'collections-panel');
  const trigger = button('More for Group 2');
  expect(add.nextElementSibling).toBe(trigger);
  expect(trigger).toHaveAttribute('aria-haspopup', 'menu');
  fireEvent.click(trigger);
  expect(trigger).toHaveAttribute('aria-expanded', 'true');
  expect(item('Rename')).toHaveFocus();
  key(item('Rename'), 'Escape');
  await waitFor(() => expect(tab('Group 2')).toHaveFocus());
  fireEvent.click(tab('Pinned'));
  expect(add.nextElementSibling).toBeNull();
});

it('names the deleted collection in the Undo toast', async () => {
  await setup(1);
  key(tab('Group 1'), 'Delete');
  fireEvent.click(button('Delete'));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  await waitFor(() => expect(screen.getByText('Deleted “Group 1”. Its documents stay in the library.')).toBeVisible());
  expect(button('Undo')).toBeVisible();
});

it('reports a missing collection when assigning a drop to a deleted group', async () => {
  const strip = vi.spyOn(tabs, 'CollectionTabs');
  try {
    render(<HistoryProvider><ReaderProvider><LibraryView onOpenRecent={vi.fn()} /><ToastHost /></ReaderProvider></HistoryProvider>);
    strip.mock.lastCall![0].onDropCards(id(99), ['doc0']);
    expect(await screen.findByText('That collection no longer exists.')).toBeVisible();
  } finally {
    strip.mockRestore();
  }
});

it('returns focus to add on Escape and follows the collection after a keyboard move', async () => {
  await setup(2);
  fireEvent.click(button('New collection'));
  enter('Draft', 'Escape');
  await waitFor(() => expect(button('New collection')).toHaveFocus());
  fireEvent.click(tab('Group 1'));
  key(tab('Group 1'), 'ArrowRight', true);
  await waitFor(() => expect(names()).toEqual(['Group 2', 'Group 1']));
  await waitFor(() => expect(tab('Group 1')).toHaveFocus());
});
