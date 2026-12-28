import { createExternalState } from '../../store/externalState';
import type { SplitDirection } from '../../store/windowTree';

export interface Dock {
  host?: string;
  direction: SplitDirection;
  ratio: number;
  /** Papers whose study sheet the dock shows while the host window has them. A notebook page takes its place. */
  sheets?: readonly string[];
  /** Papers whose study sheet was put aside. A slip at the pane's edge brings it back, also after a restart. */
  aside: readonly string[];
}
interface SavedDock extends Omit<Dock, 'host' | 'sheets' | 'aside'> {
  /** The notebook page. Without one it was the paper's study sheet. */
  pageId?: string;
  documentId: string;
  ordinal: number;
}
export const layoutKey = 'lexipdf:notebook-layout';
const asideKey = 'lexipdf:sheets-aside';
function readAside(): string[] {
  try {
    const ids = JSON.parse(localStorage.getItem(asideKey) ?? '[]');
    return Array.isArray(ids) ? ids.filter(id => typeof id === 'string') : [];
  } catch { return []; }
}
export const dock = createExternalState<Dock>({ direction: 'vertical', ratio: .42, aside: readAside() });
export function setAside(documentId: string, on: boolean) {
  const { aside } = dock.getSnapshot();
  if (aside.includes(documentId) === on) return;
  const next = on ? [...aside, documentId] : aside.filter(id => id !== documentId);
  dock.patch({ aside: next });
  try { localStorage.setItem(asideKey, JSON.stringify(next)); } catch { /* It lasts until the app closes. */ }
}
export const clampRatio = (value: number) => Math.max(.25, Math.min(.7, value));

/** What the dock takes of a pane when it stands beside the PDF. The same sum as `--nb-size` in notebook.css. */
export const dockWidth = (pane: number, ratio: number) => Math.max(Math.min(240, pane * .55), Math.min(pane * ratio, pane * .75));

export function readDock(): SavedDock | undefined {
  try {
    const value = JSON.parse(localStorage.getItem(layoutKey) ?? 'null');
    if (!value || !['string', 'undefined'].includes(typeof value.pageId) || typeof value.documentId !== 'string'
      || !Number.isInteger(value.ordinal) || value.ordinal < 0 || !Number.isFinite(value.ratio)
      || !['horizontal', 'vertical'].includes(value.direction)) return;
    return { ...value, ratio: clampRatio(value.ratio) };
  } catch { return; }
}

export function saveDock(value?: SavedDock) {
  try {
    if (value) localStorage.setItem(layoutKey, JSON.stringify(value));
    else localStorage.removeItem(layoutKey);
  } catch { /* Reading and editing still work without session storage. */ }
}

/** A page view beside the dock: `before` sees the pages where they are, `after` lays them out for the room they have now. */
interface DockedView { before: () => void; after: () => void }
const views = new Map<HTMLElement, DockedView>();
let moving: Set<DockedView> | undefined;

export function watchDock(root: HTMLElement, view: DockedView) {
  views.set(root, view);
  return () => { views.delete(root); };
}

/**
 * Called just before the dock takes room in `container` or gives it back. The dock loads by itself, so the page can't
 * tell from its own render. Everything one commit does to the dock is one move, laid out before the next frame.
 */
export function dockMoves(container: HTMLElement) {
  if (!moving) {
    moving = new Set();
    queueMicrotask(() => {
      moving = undefined;
      for (const view of [...views.values()]) view.after();
    });
  }
  for (const [root, view] of views) {
    if (moving.has(view) || !container.contains(root)) continue;
    moving.add(view);
    view.before();
  }
}
