import { placeholderPane } from '../../store/placeholderPanes';
import { placeholdersView as view } from '../../store/placeholdersView';
import type { Placeholder } from '../phase28Contracts';
import type { HistoryActions } from '../../store/useHistoryStore';
import type { ReadingAnchor } from '../../types';
import type { Command } from './types';

// `preview.ts` takes the pane from here: a shared chunk of its own would add its name to the startup script.
export { placeholderPane };

function compare(a: ReadingAnchor, b: ReadingAnchor) {
  return a.page - b.page || a.y - b.y;
}

function nearby(items: readonly Placeholder[], line: ReadingAnchor, height: number) {
  if (height <= 0) return;
  return items.filter(p => p.page === line.page && Math.abs(p.y - line.y) * height <= 24 + 1e-8)
    .sort((a, b) => Math.abs(a.y - line.y) - Math.abs(b.y - line.y))[0];
}

function nearest(items: readonly Placeholder[], line: ReadingAnchor) {
  const distance = (p: Placeholder) => Math.abs(p.page + p.y - line.page - line.y);
  return [...items].sort((a, b) => distance(a) - distance(b))[0];
}

function undoRemoval(history: HistoryActions, removed: readonly Placeholder[], replacement?: Placeholder) {
  return {
    labelKey: 'history.undo' as const,
    onAction() {
      const { documentId } = removed[0];
      const current = view.list(documentId);
      // Do not overwrite a slot that has since been reused.
      const safe = removed.filter(p => current.find(item => item.slot === p.slot)?.id === replacement?.id);
      if (safe.length) view.restore(documentId, safe);
      history.dismissToast();
    },
  };
}

export const dropPlaceholder: Command = {
  async run(args, ctx) {
    const pane = placeholderPane(ctx);
    if (!pane) return;
    const { documentId, count, history } = pane;
    const line = pane.read();
    const options = args as Partial<ReadingAnchor> & { toggle?: boolean } | undefined;
    const page = options?.page ?? line?.page;
    const y = options?.y ?? line?.y;
    if (page == null || y == null) return;
    const hit = nearby(view.list(documentId, count), { page, y }, pane.height(page));
    if (hit) return options?.toggle ? liftPlaceholder.run(hit.slot, ctx) : hit;
    const result = view.drop(documentId, page, y, count);
    if (!result) return;
    const { placeholder, replaced } = result;
    if (replaced) {
      history?.showToast({
        key: 'placeholder.moved', params: { n: placeholder.slot },
        action: undoRemoval(history, [replaced], placeholder),
      }, documentId);
    } else history?.showToast({ key: 'placeholder.dropped', params: { n: placeholder.slot } });
    return placeholder;
  },
};

/** A slot, `'nearest'` (the menu row, which has no slip under it), or nothing: the slip at the reading line. */
export const liftPlaceholder: Command = {
  async run(slot, ctx) {
    const pane = placeholderPane(ctx);
    if (!pane) return;
    const { documentId, count, history } = pane;
    const items = view.list(documentId, count);
    const line = pane.read();
    const hit = slot === 'nearest' && line ? nearest(items, line)
      : slot === undefined && line ? nearby(items, line, pane.height(line.page)) : items.find(p => p.slot === slot);
    if (!hit) return;
    view.lift(documentId, hit.slot);
    history?.showToast({
      key: 'placeholder.lifted', params: { n: hit.slot }, action: undoRemoval(history, [hit]),
    }, documentId);
    return hit;
  },
};

export const goToPlaceholder: Command = {
  async run(slot, ctx) {
    const pane = placeholderPane(ctx);
    if (!pane) return;
    const items = [...view.list(pane.documentId, pane.count)].sort(compare);
    if (!items.length) {
      pane.history?.showToast({ key: 'placeholder.none' });
      return;
    }
    if (slot !== 'next' && slot !== 'previous') {
      const hit = items.find(p => p.slot === slot);
      if (hit) pane.jump(hit);
      return;
    }
    const line = pane.read();
    if (!line) return;
    const hit = nearby(items, line, pane.height(line.page));
    if (items.length === 1 && hit) return pane.back();
    const step = slot === 'previous' ? -1 : 1;
    if (step < 0) items.reverse();
    const current = hit ?? line;
    pane.jump(items.find(p => compare(p, current) * step > 0) ?? items[0]);
  },
};

export const clearPlaceholders: Command = {
  async run(_args, ctx) {
    const pane = placeholderPane(ctx);
    if (!pane) return;
    const { history, documentId } = pane;
    const removed = view.clear(documentId);
    if (removed.length) history?.showToast({
      key: 'placeholder.cleared', action: undoRemoval(history, removed),
    }, documentId);
  },
};
