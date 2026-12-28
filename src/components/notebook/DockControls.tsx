import { useLayoutEffect, useRef, useSyncExternalStore } from 'react';
import { Columns2, Rows2 } from 'lucide-react';
import { clampRatio, dock, dockMoves } from '../../core/notebook/layout';
import { useI18n } from '../../i18n';
import { useReaderActions, useReaderSelector } from '../../store/useReaderStore';
import { listLeaves } from '../../store/windowTree';
import { IconButton } from '../layout/controls';
import { words } from './labels';

type DockWords = Record<'below' | 'beside' | 'moveHere', string>;

/** `documentId` limits the windows it can move to: a study sheet stays with its paper. */
export function DockControls({ labels, documentId }: { labels?: DockWords; documentId?: string }) {
  const { locale } = useI18n();
  const copy = labels ?? words[locale];
  const reader = useReaderActions();
  const { host, direction } = useSyncExternalStore(dock.subscribe, dock.getSnapshot);
  const tree = useReaderSelector(({ state }) => state.windowTree);
  const { tabs } = reader.getReaderState();
  const named = listLeaves(tree).map((pane, i) => ({ ...pane, n: i + 1, meta: tabs.find(tab => tab.tabId === pane.tabId)?.docMeta }));
  const panes = documentId ? named.filter(({ meta }) => meta?.id === documentId) : named;
  const vertical = direction === 'vertical';
  return <div className="nb-controls">
    {panes.length > 1 && <select value={host} aria-label={copy.moveHere} onChange={e => {
      const target = e.currentTarget.value;
      reader.focusWindow(target);
      dock.patch({ host: target });
    }}>
      {panes.map(({ id, n, meta }) => <option key={id} value={id}>
        {n} · {meta?.name}
      </option>)}
    </select>}
    <IconButton label={vertical ? copy.below : copy.beside}
      onClick={() => dock.patch({ direction: vertical ? 'horizontal' : 'vertical' })}>
      {vertical ? <Rows2 /> : <Columns2 />}
    </IconButton>
  </div>;
}

export function DockDivider({ label }: { label?: string }) {
  const { locale } = useI18n();
  const { ratio, direction } = useSyncExternalStore(dock.subscribe, dock.getSnapshot);
  const vertical = direction === 'vertical';
  const ref = useRef<HTMLDivElement>(null);
  const drag = useRef<{ start: number; size: number; next: number } | null>(null);
  useLayoutEffect(() => {
    const container = ref.current?.parentElement?.parentElement;
    if (!container) return;
    dockMoves(container);
    container.dataset.notebookDock = direction;
    return () => {
      dockMoves(container);
      delete container.dataset.notebookDock;
    };
  }, [direction]);
  // Dragging or stepping the divider is not a move: the page follows it as it follows the window's edge.
  useLayoutEffect(() => {
    const container = ref.current?.parentElement?.parentElement;
    container?.style.setProperty('--nb-share', ratio * 100 + '%');
    return () => { container?.style.removeProperty('--nb-share'); };
  }, [ratio]);
  return <div className="nb-divider" ref={ref} role="separator" aria-label={label ?? words[locale].resize} tabIndex={0}
    aria-orientation={direction} aria-valuemin={25} aria-valuemax={70} aria-valuenow={Math.round(ratio * 100)}
    onKeyDown={e => {
      const grow = vertical ? 'ArrowLeft' : 'ArrowUp';
      const shrink = vertical ? 'ArrowRight' : 'ArrowDown';
      if (e.key !== grow && e.key !== shrink && e.key !== 'Home') return;
      e.preventDefault();
      e.stopPropagation();
      dock.patch({ ratio: e.key === 'Home' ? .42 : clampRatio(ratio + (e.key === grow ? .05 : -.05)) });
    }}
    onDoubleClick={() => dock.patch({ ratio: .42 })}
    onPointerDown={e => {
      if (e.button !== 0 || drag.current) return;
      const notebook = e.currentTarget.parentElement!;
      const viewer = notebook.parentElement?.querySelector<HTMLElement>(':scope > :is(.reader-scroll, .viewer-wait)');
      if (!viewer) return;
      const dimension = vertical ? 'offsetWidth' : 'offsetHeight';
      const size = notebook[dimension] + viewer[dimension];
      if (!size) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      drag.current = { start: vertical ? e.clientX : e.clientY, size, next: ratio };
    }}
    onPointerMove={e => {
      const d = drag.current;
      if (!d || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
      d.next = clampRatio(ratio + (d.start - (vertical ? e.clientX : e.clientY)) / d.size);
      e.currentTarget.parentElement!.parentElement!.style.setProperty('--nb-share', d.next * 100 + '%');
    }}
    onPointerUp={() => {
      if (drag.current) dock.patch({ ratio: drag.current.next });
      drag.current = null;
    }}
    onLostPointerCapture={e => {
      if (drag.current) e.currentTarget.parentElement!.parentElement!.style.setProperty('--nb-share', ratio * 100 + '%');
      drag.current = null;
    }} />;
}
