// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { bindView } from '../src/components/assistant/readerView';
import { viewPlan } from '../src/core/assistant/tools/view';
import { initialState, readerReducer, type OpenDocument } from '../src/store/readerState';
import { listLeaves } from '../src/store/windowTree';

function workspace() {
  let state = initialState();
  const dispatch = (action: Parameters<typeof readerReducer>[1]) => { state = readerReducer(state, action); };
  for (const instance of [1, 2]) {
    const docMeta = { id: String(instance), name: 'private.pdf', lastPage: 3, numPages: 20 };
    dispatch({ type: 'opened', document: { docMeta, instance } as OpenDocument });
  }
  const reader: Pick<Parameters<typeof bindView>[0], 'getReaderState' | 'splitWindow' | 'closeWindow' |
    'focusWindow' | 'switchTab' | 'setWindowPreferences' | 'goToPage' | 'getWindowProgress'> = {
    getReaderState: () => state,
    splitWindow: (direction, windowId) => dispatch({ type: 'split-window', direction, windowId }),
    closeWindow: windowId => dispatch({ type: 'close-window', windowId }),
    focusWindow: windowId => dispatch({ type: 'focus-window', windowId }),
    switchTab: async tabId => { dispatch({ type: 'switch-tab', tabId }); return true; },
    setWindowPreferences: (windowId, patch) => dispatch({ type: 'window-preferences', windowId, patch }),
    goToPage: (page, _rect, _pulse, _instant, windowId, _skipHistory, anchorY) => dispatch({ type: 'go', windowId, page, anchorY }),
    // The reader is 60% down whatever page is open.
    getWindowProgress: () => ({ page: state.currentPage, scale: 1, moved: true, anchor: { page: state.currentPage, y: .6 } }) as never,
  };
  const bind = () => bindView(reader as Parameters<typeof bindView>[0], true);
  return { state: reader.getReaderState, bind, run: (text: string) => bind()(viewPlan(text)!) };
}

it('keeps same-document panes independent and restores the previous layout', () => {
  const { run, state } = workspace();
  const split = run('左右分屏');
  expect(listLeaves(state().windowTree)).toHaveLength(2);
  const change = run('跳到第 12 页，把当前窗格放大到 125%');
  expect(listLeaves(state().windowTree).map(p => p.currentPage)).toEqual([3, 12]);
  expect(state().effectiveScale).toBe(1.25);
  expect(change.restore?.()).toBe(true);
  expect(state().preferences.fitMode).toBe('fit-page');
  expect(split.restore?.()).toBe(true);
  expect(listLeaves(state().windowTree)).toHaveLength(1);
});

it('goes back to the reading line, zoom and layout, not to the top of the page', () => {
  for (const back of ['undo', 'restore'] as const) {
    const { run, state } = workspace();
    const { fitMode } = state().preferences;
    const change = run('跳到第 12 页，把当前窗格放大到 125%，切换到双页模式');
    expect(back === 'undo' ? change.undo?.run() : change.restore?.()).toBe(true);
    expect(state()).toMatchObject({ currentPage: 3, navigation: { anchorY: .6 }, preferences: { fitMode, viewMode: 'single' } });
  }
});

it('closes only the pane it added, and reports what it could not put back', () => {
  const { run, state, bind } = workspace();
  run('上下分屏');
  const own = listLeaves(state().windowTree).map(p => p.id);
  const active = state().activeWindowId;
  const split = bind()(viewPlan('左右分屏')!);
  expect(listLeaves(state().windowTree)).toHaveLength(3);
  // Focus moved since. An asked-for undo still works and returns to the pane that was active.
  run('聚焦第 1 个窗格');
  expect(split.undo?.run()).toBe(true);
  expect(listLeaves(state().windowTree).map(p => p.id)).toEqual(own);
  expect(state().activeWindowId).toBe(active);
  expect(split.undo?.run()).toBe(false);
});

it('does not overwrite a manually changed view or a newly focused pane', () => {
  const { run, state, bind } = workspace();
  const change = run('放大到 125%');
  run('切换到双页模式');
  expect(change.restore?.()).toBe(false);
  expect(state().preferences.viewMode).toBe('double');
  run('上下分屏');
  const stale = bind();
  run('聚焦第 1 个窗格');
  expect(stale(viewPlan('放大到150%')!).text).toContain('视图已变化');
  expect(state().effectiveScale).toBe(1.25);
});

it('switches loaded tabs by local position only and leaves unknown tabs alone', () => {
  const { run, state } = workspace();
  expect(run('列出标签页').text).not.toContain('private.pdf');
  run('切换到第 1 个标签页');
  expect(state().opened?.instance).toBe(1);
  expect(run('switch to tab 99').text).toContain('不存在');
  expect(state().opened?.instance).toBe(1);
});

it('invalidates local confirmations when focus changes and keeps file names local', () => {
  const { run } = workspace();
  const result = run('关闭第 1 个标签页');
  expect(result.text).not.toContain('private.pdf');
  expect(result.review?.target?.name).toBe('private.pdf');
  expect(result.review?.current()).toBe(true);
  run('切换到第 1 个标签页');
  expect(result.review?.current()).toBe(false);
  expect(run('恢复最近关闭的标签页').review).toBeUndefined();
  expect(run('界面缩放到 110%').review).toBeUndefined();
});

it('does not create an invisible second pane in a wide touch-only workspace', () => {
  const { run, state } = workspace();
  const previous = window.matchMedia;
  try {
    window.matchMedia = query => ({ matches: query === '(pointer: coarse)' } as MediaQueryList);
    expect(run('左右分屏')).toMatchObject({ failed: true, text: expect.stringContaining('触控') });
    expect(listLeaves(state().windowTree)).toHaveLength(1);
  } finally {
    window.matchMedia = previous;
  }
});
