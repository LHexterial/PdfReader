import { flushSync } from 'react-dom';
import { placeholdersView } from '../../store/placeholdersView';
import { isLibraryOpen, openLibrary } from '../../store/libraryView';
import type { LeftTab, RestoredWindows, RightTab } from '../../store/readerState';
import type { HistoryActions } from '../../store/useHistoryStore';
import type { ReaderStoreValue } from '../../store/useReaderStore';
import { listLeaves } from '../../store/windowTree';
import type { WindowNode } from '../../store/windowTree';
import type { PdfDocumentMeta } from '../../types';
import { isMobileViewport, isNarrowReaderViewport } from '../../platform/runtime';
import { createId } from '../../utils/id';
import { deskLayoutsStorage, layoutSaveError } from '../storage/deskLayoutsStorage';
import type { DeskLayout, LeafAnchor, TabSessionWindows } from '../phase29Contracts';
import { buildWindows, captureWindows, layoutLeaves, reviveWindows } from './serialize';

export const LAYOUTS_CHANGED_EVENT = 'lexipdf:layouts-changed';
export const MAX_LAYOUT_NAME = 40;

/** The state and the actions of the reader store that layouts use. */
export type LayoutReader = Pick<ReaderStoreValue, 'openRecent' | 'switchTab' | 'closeTab' | 'openDesk' | 'showWindows'
  | 'setLeftTab' | 'setRightTab' | 'setPreferences' | 'getWindowProgress' | 'getWindowViewport'>
  & { getSnapshot(): Pick<ReaderStoreValue, 'state' | 'recents' | 'cachedRecentIds'> };

export type LayoutError = 'layouts.full' | 'layouts.duplicateName' | 'layouts.nameTooLong' | 'not-found';
type Result = { layout: DeskLayout } | { error: LayoutError };

// ── The saved list ───────────────────────────────────────────────────────────────────────

const byOrder = (a: DeskLayout, b: DeskLayout) => a.order - b.order || (a.id < b.id ? -1 : 1);

export async function liveLayouts(): Promise<DeskLayout[]> {
  const { layouts } = await deskLayoutsStorage.read();
  return layouts.filter(layout => layout.removedAt === undefined).sort(byOrder);
}

let queue: Promise<unknown> = Promise.resolve();
/** One change at a time, each against the list as the one before left it. */
function change<T>(work: (layouts: DeskLayout[]) => Promise<T>): Promise<T> {
  const result = queue.then(async () => work(await liveLayouts()));
  queue = result.catch(() => undefined);
  return result;
}

/** Merging keeps the later record of each id, so a change also wins over a copy stamped by a clock that runs ahead. */
async function put(layouts: DeskLayout[]) {
  await deskLayoutsStorage.merge({ layouts, marks: [] }, Date.now());
  window.dispatchEvent(new CustomEvent(LAYOUTS_CHANGED_EVENT));
}
const stamp = (layout?: DeskLayout) => Math.max(Date.now(), (layout?.updatedAt ?? -1) + 1, (layout?.removedAt ?? -1) + 1);

function newId() {
  const bytes = crypto.getRandomValues(new Uint8Array(10));
  return 'd_' + Array.from(bytes, byte => (byte % 36).toString(36)).join('');
}

/** Why this name can't be saved, or nothing. `editingId` is the layout that already has it. */
export function nameError(layouts: readonly DeskLayout[], name: string, editingId?: string): LayoutError | undefined {
  if ([...name.trim()].length > MAX_LAYOUT_NAME || name.trim().length > MAX_LAYOUT_NAME) return 'layouts.nameTooLong';
  return layoutSaveError(layouts, name, editingId);
}

function clip(text: string, length: number) {
  if (text.length <= length) return text;
  const cut = text.slice(0, length + 1);
  const space = cut.lastIndexOf(' ');
  // Not through a surrogate pair either.
  return (space > length / 2 ? cut.slice(0, space) : cut.slice(0, length).replace(/[\uD800-\uDBFF]$/, '')).trimEnd();
}

/** `format` around as much of the title as fits, numbered while the name is taken. */
export function freeName(layouts: readonly DeskLayout[], title: string, format: (title: string) => string): string {
  for (let n = 1; ; n++) {
    const suffix = n > 1 ? ' ' + n : '';
    const room = MAX_LAYOUT_NAME - format('').length - suffix.length;
    const name = (format(clip(title.trim(), Math.max(1, room))) + suffix).trim();
    if (nameError(layouts, name, '') !== 'layouts.duplicateName') return name;
  }
}

export type LayoutDraft = Pick<DeskLayout, 'tree' | 'activeLeaf' | 'panels'>;

export function createLayout(name: string, positions: boolean, draft: LayoutDraft): Promise<Result> {
  return change(async layouts => {
    const error = nameError(layouts, name);
    if (error) return { error };
    const now = Date.now();
    const layout: DeskLayout = { ...draft, id: newId(), name: name.trim(), positions,
      order: Math.max(0, ...layouts.map(({ order }) => order + 1)), createdAt: now, updatedAt: now };
    await put([layout]);
    setOrigin(layout.id);
    return { layout };
  });
}

export function updateLayout(id: string, patch: Partial<LayoutDraft & Pick<DeskLayout, 'name' | 'positions'>>): Promise<Result> {
  return change(async layouts => {
    const old = layouts.find(layout => layout.id === id);
    if (!old) return { error: 'not-found' };
    const name = patch.name?.trim() ?? old.name;
    // Two devices may have saved the same name. Keeping it is fine, taking it isn't (R12d).
    const error = name !== old.name && nameError(layouts, name, id);
    if (error) return { error };
    const layout = { ...old, ...patch, name, updatedAt: stamp(old) };
    await put([layout]);
    return { layout };
  });
}

export function duplicateLayout(id: string, copyName: (name: string) => string): Promise<Result> {
  return change(async layouts => {
    const index = layouts.findIndex(layout => layout.id === id);
    if (index < 0) return { error: 'not-found' };
    const old = layouts[index];
    const name = freeName(layouts, old.name, copyName);
    const error = nameError(layouts, name);
    if (error) return { error };
    const now = Date.now();
    const layout = { ...old, id: newId(), name, createdAt: now, updatedAt: now };
    await put(placed([...layouts.slice(0, index + 1), layout, ...layouts.slice(index + 1)], index + 1));
    return { layout };
  });
}

/** The records to write so that `list[index]` sorts where it stands: itself alone, unless its neighbours leave no gap. */
function placed(list: DeskLayout[], index: number): DeskLayout[] {
  const item = list[index];
  const before = list[index - 1]?.order;
  const after = list[index + 1]?.order;
  const order = before === undefined ? (after ?? 1) - 1 : after === undefined ? before + 1 : (before + after) / 2;
  if ((before === undefined || order > before) && (after === undefined || order < after)) return [{ ...item, order }];
  return list.map((layout, i) => layout.order === i && layout !== item ? layout
    : { ...layout, order: i, updatedAt: layout === item ? layout.updatedAt : stamp(layout) });
}

export function moveLayout(id: string, to: number): Promise<void> {
  return change(async layouts => {
    const from = layouts.findIndex(layout => layout.id === id);
    const index = Math.max(0, Math.min(layouts.length - 1, to));
    if (from < 0 || from === index) return;
    const [moved] = layouts.splice(from, 1);
    layouts.splice(index, 0, { ...moved, updatedAt: stamp(moved) });
    await put(placed(layouts, index));
  });
}

/** Marks the layout as removed (R12b). The result puts it back. */
export function removeLayout(id: string): Promise<(() => Promise<void>) | undefined> {
  return change(async layouts => {
    const old = layouts.find(layout => layout.id === id);
    if (!old) return;
    const removed = { ...old, removedAt: stamp(old) };
    await put([removed]);
    return () => change(() => put([{ ...old, updatedAt: stamp(removed) }]));
  });
}

// ── Where the current windows came from ─────────────────────────────────────────────────

const originKey = 'lexipdf:desk-layout';
let origin: string | undefined;
function setOrigin(id: string | undefined) {
  origin = id;
  // For this browser tab only, as the arrangement itself comes back after a reload.
  try {
    if (id) sessionStorage.setItem(originKey, id);
    else sessionStorage.removeItem(originKey);
  } catch { /* The dialog then offers a new layout after a reload. */ }
}
function getOrigin() {
  try { return origin ??= sessionStorage.getItem(originKey) ?? undefined; } catch { return origin; }
}

/** The layout these windows came from, while they still share a document with it. */
export function currentLayout(layouts: readonly DeskLayout[], { tree }: TabSessionWindows): DeskLayout | undefined {
  const layout = layouts.find(({ id }) => id === getOrigin());
  const open = new Set(layoutLeaves(tree).map(({ documentId }) => documentId));
  return layout && layoutLeaves(layout.tree).some(({ documentId }) => open.has(documentId)) ? layout : undefined;
}

// ── Capturing and opening ───────────────────────────────────────────────────────────────

export function captureLayout(reader: LayoutReader): LayoutDraft | undefined {
  const { state } = reader.getSnapshot();
  const windows = captureWindows(state, (windowId, tabId) => {
    const anchor = reader.getWindowProgress(windowId, tabId)?.anchor;
    return anchor && { ...anchor, x: reader.getWindowViewport(windowId, tabId)?.x };
  }, documentId => placeholdersView.list(documentId).map(({ slot, page, y }) => ({ slot, page, y })));
  const { leftSidebarOpen, rightInspectorOpen } = state.preferences;
  return windows && { ...windows, panels: {
    sidebar: leftSidebarOpen ? 'open' : isNarrowReaderViewport() ? 'hidden' : 'rail', sidebarTab: state.leftTab,
    inspector: rightInspectorOpen, inspectorTab: state.rightTab,
  } };
}

type Panels = { leftSidebarOpen: boolean; rightInspectorOpen: boolean; leftTab: LeftTab; rightTab: RightTab };
const leftTabs: readonly string[] = ['outline', 'thumbnails', 'bookmarks', 'search'] satisfies LeftTab[];
const rightTabs: readonly string[] = ['translate', 'annotations', 'vocab', 'ask'] satisfies RightTab[];

function showPanels(reader: LayoutReader, { leftTab, rightTab, ...open }: Panels) {
  // Choosing a sidebar tab opens the sidebar, so whether it is open comes last.
  reader.setLeftTab(leftTab);
  reader.setRightTab(rightTab);
  reader.setPreferences(open);
}

/** Shows the windows once the document of the active pane is ready, so a failure or a cancelled password changes nothing. */
async function arrange(reader: LayoutReader, build: () => RestoredWindows | undefined, documents: readonly PdfDocumentMeta[],
  panels?: Panels, onShow?: () => void) {
  const planned = build();
  if (!planned) return false;
  const active = listLeaves(planned.tree).find(({ id }) => id === planned.activeWindowId)!;
  const show = () => {
    // The reader may have scrolled, split or closed something while the file was read.
    const windows = build();
    if (!windows) return;
    onShow?.();
    reader.showWindows(windows, [...documents]);
    if (panels) showPanels(reader, panels);
    shown = true;
  };
  let shown = false;
  if (active.missing) {
    flushSync(show);
    return shown;
  }
  const commit = async (activate: () => void, signal?: AbortSignal) => {
    if (signal?.aborted) return;
    flushSync(() => { activate(); show(); });
  };
  const tab = reader.getSnapshot().state.tabs.find(({ tabId }) => tabId === active.tabId);
  if (tab) await reader.switchTab(tab.tabId, commit);
  else {
    const meta = documents.find(({ id }) => `tab-${id}` === active.tabId);
    if (meta) await reader.openRecent(meta, undefined, commit);
  }
  return shown;
}

/**
 * Opens a layout in place of the current windows. Every open tab stays. A document that isn't on this device keeps its
 * pane, so the file can be dropped there. Undo puts back the windows, positions, panels and placeholders of before.
 */
export async function openLayout(id: string, reader: LayoutReader, history?: Pick<HistoryActions, 'showToast' | 'dismissToast'>) {
  const layout = (await liveLayouts()).find(item => item.id === id);
  if (!layout) return false;
  const leaves = layoutLeaves(layout.tree);
  const documents = [...new Set(leaves.map(({ documentId }) => documentId))];
  const { state: { tabs, leftTab, rightTab }, recents } = reader.getSnapshot();
  const known = new Map<string, PdfDocumentMeta>([...recents, ...tabs.map(({ docMeta }) => docMeta)].map(meta => [meta.id, meta]));
  for (const { documentId, anchor } of leaves) {
    // Removed from the Library since. `size: 0` says that its record is unknown until the file comes back.
    if (!known.has(documentId)) known.set(documentId, { id: documentId, name: '', size: 0, numPages: anchor.page, lastPage: 1, lastOpenedAt: 0 });
  }
  const build = () => {
    const { state, cachedRecentIds } = reader.getSnapshot();
    const lastRead = (documentId: string): LeafAnchor => {
      const pane = listLeaves(state.windowTree).find(({ tabId }) => tabId === `tab-${documentId}`);
      const { lastAnchor, lastPage = 1 } = known.get(documentId)!;
      return (pane && reader.getWindowProgress(pane.id, pane.tabId)?.anchor) ?? lastAnchor ?? { page: lastPage, y: 0 };
    };
    return buildWindows(layout, {
      document: documentId => known.get(documentId),
      cached: documentId => cachedRecentIds.has(documentId)
        || state.tabs.some(tab => tab.documentId === documentId && tab.runtime !== null),
      ...(layout.positions ? {} : { position: lastRead }),
      nextWindowSeq: state.nextWindowSeq, sequence: state.navigation.sequence + 1,
      defaults: state.viewDefaults, entering: true,
    });
  };
  const { sidebar, sidebarTab = '', inspector, inspectorTab = '' } = layout.panels;
  // In a narrow window the panels are drawers over the page.
  const panels = isNarrowReaderViewport() || isMobileViewport() ? undefined : {
    leftTab: leftTabs.includes(sidebarTab) ? sidebarTab as LeftTab : leftTab,
    rightTab: rightTabs.includes(inspectorTab) ? inspectorTab as RightTab : rightTab,
    leftSidebarOpen: sidebar === 'open', rightInspectorOpen: inspector,
  };
  let before!: ReturnType<typeof snapshot>;
  const shown = await arrange(reader, build, documents.map(documentId => known.get(documentId)!), panels,
    () => { before = snapshot(reader, documents); });
  if (!shown) return false;
  setOrigin(layout.id);
  if (layout.positions) for (const { documentId, placeholders } of leaves) {
    // The layout's placeholders take their slots back. One dropped since in another slot stays.
    if (placeholders?.length) placeholdersView.restore(documentId, placeholders.map(mark => (
      { ...mark, id: createId(), documentId, createdAt: Date.now() })));
  }

  const undo = async () => {
    history?.dismissToast();
    const isOpen = (tabId: string) => reader.getSnapshot().state.tabs.some(tab => tab.tabId === tabId);
    const added = documents.map(documentId => `tab-${documentId}`).filter(tabId => !before.tabs.has(tabId));
    const back = () => {
      const { nextWindowSeq, navigation } = reader.getSnapshot().state;
      return before.tree && reviveWindows(before.tree, before.activeWindowId, isOpen, nextWindowSeq, navigation.sequence + 1);
    };
    if (before.deskOpen || !before.tree) {
      const windows = back();
      flushSync(() => {
        if (windows) reader.showWindows(windows, [], true);
        else if (before.deskOpen) reader.openDesk();
        if (panels) showPanels(reader, before.panels);
      });
      if (before.library) openLibrary();
    } else if (!await arrange(reader, back, [], panels && before.panels)) return;
    // Only the tabs this layout brought.
    for (const tabId of added) if (isOpen(tabId)) flushSync(() => reader.closeTab(tabId));
    for (const [documentId, marks] of before.placeholders) {
      placeholdersView.clear(documentId);
      if (marks.length) placeholdersView.restore(documentId, marks);
    }
    setOrigin(before.origin);
  };
  history?.showToast({ key: 'layouts.opened', params: { name: layout.name },
    action: { labelKey: 'history.undo', onAction: () => void undo() } });
  return true;
}

/** What Undo needs. A pane's live scroll position is gone once its viewer is. */
function snapshot(reader: LayoutReader, documents: readonly string[]) {
  const { windowTree, activeWindowId, deskOpen, tabs, leftTab, rightTab, preferences } = reader.getSnapshot().state;
  const visit = (node: WindowNode): WindowNode => {
    if (node.kind === 'split') return { ...node, first: visit(node.first), second: visit(node.second) };
    // The reading line, as a layout saves it. The top of the viewport moves when the pane is measured again.
    const anchor = reader.getWindowProgress(node.id, node.tabId)?.anchor;
    const x = reader.getWindowViewport(node.id, node.tabId)?.x ?? .5;
    return anchor ? { ...node, viewport: { ...anchor, x, resume: true }, currentPage: anchor.page } : node;
  };
  return {
    tree: windowTree ? visit(windowTree) : undefined, activeWindowId, deskOpen, library: isLibraryOpen(), origin: getOrigin(),
    tabs: new Set(tabs.map(({ tabId }) => tabId)),
    placeholders: documents.map(documentId => [documentId, placeholdersView.list(documentId)] as const),
    panels: { leftTab, rightTab, leftSidebarOpen: preferences.leftSidebarOpen, rightInspectorOpen: preferences.rightInspectorOpen },
  };
}
