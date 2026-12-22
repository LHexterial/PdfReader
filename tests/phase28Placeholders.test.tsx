// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { runCommand } from '../src/core/commands/catalogue';
import { registerPlaceholderPane } from '../src/store/placeholderPanes';
import { placeholdersView as view, TAB_SESSION_KEY, TABS_CHANGED_EVENT } from '../src/store/placeholdersView';
import { createHistoryStore } from '../src/store/useHistoryStore';
import { PlaceholderSlips } from '../src/components/viewer/PlaceholderSlips';

const documentId = 'paper';
const ctx = { documentId, paneId: 'pane', locale: 'en' };
const jump = vi.fn();
const back = vi.fn();
const history = createHistoryStore();
let line = { page: 1, y: .3 };
const list = () => view.list(documentId);
const drop = (page: number, y = .4) => runCommand('drop_placeholder', { page, y }, ctx);
const toggle = () => runCommand('drop_placeholder', { toggle: true }, ctx);
const go = (slot: number | string) => runCommand('go_to_placeholder', slot, ctx);
const tabs = (detail: string[]) => window.dispatchEvent(new CustomEvent(TABS_CHANGED_EVENT, { detail }));

beforeEach(() => {
  localStorage.setItem(TAB_SESSION_KEY, JSON.stringify({ documentIds: [documentId], activeDocumentId: documentId }));
  line = { page: 1, y: .3 };
  return registerPlaceholderPane(() => ({ documentId, count: 20, read: () => line, height: () => 1000,
    jump, back, history }));
});
afterEach(() => {
  cleanup();
  history.dismissToast();
  view.clear(documentId);
  localStorage.clear();
  vi.clearAllMocks();
  vi.useRealTimers();
});

it('fills free slots and replaces only the oldest, with an actionable Undo', async () => {
  vi.useFakeTimers();
  await drop(7);
  vi.advanceTimersByTime(1);
  await drop(3);
  await drop(5);
  await runCommand('lift_placeholder', 1, ctx);
  vi.advanceTimersByTime(1);
  await drop(9);
  const before = list();
  await drop(12);
  expect(list().map(p => p.page)).toEqual([9, 12, 5]);
  const toast = history.getSnapshot().toast;
  expect(toast).toMatchObject({ key: 'placeholder.moved', params: { n: 2 } });
  toast!.action!.onAction();
  expect(list()).toEqual(before);
  await runCommand('clear_placeholders', undefined, ctx);
  expect(list()).toEqual([]);
});

it('toggles within 24 CSS pixels and keeps farther positions on one page', async () => {
  await toggle();
  line.y = .325;
  await toggle();
  expect(list()).toHaveLength(2);
  line.y = .349;
  await toggle();
  expect(list().map(p => p.y)).toEqual([.3]);
  await runCommand('lift_placeholder', undefined, ctx);
  expect(list()).toHaveLength(1);
});

it('lifts the nearest slip from the menu, however far the reader is', async () => {
  await drop(2);
  await drop(9, .1);
  await drop(9, .8);
  line = { page: 8, y: .9 };
  await runCommand('lift_placeholder', 'nearest', ctx);
  expect(list().map(p => p.slot)).toEqual([1, 3]);
  expect(history.getSnapshot().toast).toMatchObject({ key: 'placeholder.lifted', params: { n: 2 } });
  history.getSnapshot().toast!.action!.onAction();
  expect(list()).toHaveLength(3);
});

it('cycles in page and y order, wraps, follows slots and goes back from a lone slip', async () => {
  await drop(6, .6);
  await go('next');
  expect(jump).toHaveBeenLastCalledWith(list()[0]);
  line = { page: 6, y: .6 };
  await go('next');
  expect(back).toHaveBeenCalledOnce();
  await drop(6, .1);
  await drop(2);
  await go('previous');
  expect(jump).toHaveBeenLastCalledWith(list()[1]);
  await go('next');
  expect(jump).toHaveBeenLastCalledWith(list()[2]);
  await go(1);
  expect(jump).toHaveBeenLastCalledWith(list()[0]);
});

it('restores session data after memory eviction and clears it when the tab closes', async () => {
  await drop(8);
  const saved = localStorage.getItem(TAB_SESSION_KEY)!;
  localStorage.clear();
  tabs([]);
  localStorage.setItem(TAB_SESSION_KEY, saved);
  expect(list()[0]).toMatchObject({ page: 8, slot: 1 });
  localStorage.setItem(TAB_SESSION_KEY, JSON.stringify({ documentIds: [], activeDocumentId: null }));
  tabs([]);
  expect(list()).toEqual([]);
});

it.each(['left', 'right'] as const)('renders on the %s edge, jumps on click and animates removal', async side => {
  await drop(3);
  const { container } = render(<PlaceholderSlips documentId={documentId} pageNumber={3} side={side} />);
  const button = screen.getByRole('button', { name: /Placeholder 1/ });
  expect(button.closest('.placeholder-slip')).toHaveAttribute('data-side', side);
  expect(button).toHaveAttribute('data-tip-keys', "' + M");
  fireEvent.click(button);
  expect(jump).toHaveBeenCalledWith(list()[0]);
  await act(async () => fireEvent.click(screen.getByRole('button', { name: /Lift/ })));
  expect(list()).toHaveLength(0);
  expect(container.querySelector('.placeholder-slip')).toHaveAttribute('data-state', 'leaving');
});

it('can undo lifting and clearing, without overwriting reused slots', async () => {
  await drop(2);
  await drop(3);
  const before = list();
  await runCommand('lift_placeholder', 1, ctx);
  history.getSnapshot().toast?.action?.onAction();
  expect(list()).toEqual(before);
  await runCommand('clear_placeholders', undefined, ctx);
  const undo = history.getSnapshot().toast?.action?.onAction;
  await drop(7);
  undo?.();
  expect(list().map(p => p.page)).toEqual([7, 3]);
});

it('keeps a delayed command out of a different document', async () => {
  await runCommand('drop_placeholder', { toggle: true }, { ...ctx, documentId: 'closed' });
  expect(list()).toEqual([]);
  expect(view.list('closed')).toEqual([]);
});
