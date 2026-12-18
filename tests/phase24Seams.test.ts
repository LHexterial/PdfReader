// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { expect, it, vi } from 'vitest';
import { createHistoryStore } from '../src/store/useHistoryStore';
import { createAnnotationStore } from '../src/store/useAnnotationStore';
import { getPeekState, pinPeek, sameSubject, setPinnedFollow, showPeek, clearPeeks } from '../src/store/usePeekStore';

it('restores the cleared comment through the toast action and reload', async () => {
  const history = createHistoryStore();
  history.setActiveDocument('a');
  const store = createAnnotationStore(history);
  await store.openDocument('a');
  const record = await store.create({ documentId: 'a', pageNumber: 1, kind: 'highlight', color: 'amber',
    quote: 'a', rects: [{ x: 0, y: 0, width: .1, height: .1 }], comment: 'original' });
  await store.update(record!, { comment: '' }, { toast: { key: 'margin.cleared' } });
  expect(store.getSnapshot().annotations[0].comment).toBe('');
  const toast = history.getSnapshot().toast!;
  expect(toast.key).toBe('margin.cleared');
  toast.action!.onAction();
  await vi.waitFor(() => expect(store.getSnapshot().annotations[0].comment).toBe('original'));
  await store.reload();
  expect(store.getSnapshot().annotations[0].comment).toBe('original');
  store.dispose();
  history.dispose();
});

it('distinguishes reference keys and updates pinned follow', () => {
  const subject = { kind: 'internal', target: { pageNumber: 2 }, sourcePage: 1 } as const;
  expect(sameSubject(subject, { ...subject, referenceKey: 'r' })).toBe(false);
  showPeek({ windowId: 'w', docInstance: 1, trigger: 'focus', subject,
    anchor: { top: 1, left: 1, bottom: 2, right: 2, width: 1, height: 1 } });
  setPinnedFollow(pinPeek({ x: 1, y: 1, width: 300 })!, false);
  expect(getPeekState().pinned[0].follow).toBe(false);
  clearPeeks();
});
