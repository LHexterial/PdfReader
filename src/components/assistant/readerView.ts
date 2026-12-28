import { flushSync } from 'react-dom';
import { isQuery, type ViewControl, type ViewReview } from '../../core/assistant/tools/view';
import { getRenderBudget, isNarrowReaderViewport } from '../../platform/runtime';
import type { ReaderState, WindowPreferencesPatch } from '../../store/readerState';
import type { useReaderActions } from '../../store/useReaderStore';
import { listLeaves, MAX_WINDOWS, type WindowNode } from '../../store/windowTree';

type Reader = ReturnType<typeof useReaderActions>;

export const lastClosed = new WeakMap<Reader, NonNullable<ViewReview['target']>>();

// Capture only scalar view data. A chat receipt must not retain an old PDF runtime.
function signature(state: ReaderState) {
  function tree(node: WindowNode | null): unknown {
    if (!node) return null;
    if (node.kind === 'split') return [node.direction, node.ratio, tree(node.first), tree(node.second)];
    return [node.id, node.tabId, node.currentPage, node.fitMode, node.fitMode === 'manual' && node.effectiveScale,
      node.viewMode, node.rotation, node.doublePageCover];
  }
  return JSON.stringify([state.opened?.instance, state.activeWindowId, state.tabs.map(t => t.tabId), tree(state.windowTree)]);
}

function describe(state: ReaderState, zh: boolean) {
  const { currentPage, effectiveScale, preferences: { viewMode, fitMode } } = state;
  const mode = viewMode === 'double' ? (zh ? '双页' : 'Double page') : (zh ? '单页' : 'Single page');
  const zoom = fitMode === 'manual' ? Math.round(effectiveScale * 10000) / 100 + '%'
    : fitMode === 'fit-width' ? (zh ? '适宽' : 'Fit width') : (zh ? '适合页面' : 'Fit page');
  return [zh ? '第 ' + currentPage + ' 页' : 'Page ' + currentPage, zoom, mode].join(' · ');
}

export function bindView(reader: Reader, zh: boolean): ViewControl {
  // The view this request last saw. Its own steps move it on, a hand on the page does not.
  let seen = signature(reader.getReaderState());
  const theme = reader.getReaderState().preferences.theme;
  const conflict = { failed: true, text: zh ? '视图已变化，请重新发送指令' : 'The view changed. Send the request again.' };
  const run: ViewControl = steps => {
    const state = reader.getReaderState();
    const id = state.activeWindowId;
    const first = steps[0];
    const before = signature(state);
    // A lookup reports the view as it is now, so later steps may build on it.
    if (!id || state.deskOpen || state.loading || (before !== seen && !isQuery(first.name))) return conflict;
    const panes = listLeaves(state.windowTree);
    const tabIndex = state.tabs.findIndex(t => t.tabId === state.activeTabId);
    if (first.name === 'save_layout') {
      window.dispatchEvent(new CustomEvent('lexipdf:save-layout', { detail: {
        args: {}, context: { documentId: state.opened?.docMeta.id, locale: zh ? 'zh-CN' : 'en' },
      } }));
      return { text: zh ? '请在布局对话框中确认保存' : 'Confirm the save in the layout dialog.' };
    }
    if (first.name === 'set_reading_preferences' || first.name === 'close_saved_tab' || first.name === 'restore_tab') {
      const current = () => {
        const now = reader.getReaderState();
        // A theme or interface size has nothing to do with the page, so reading on does not cancel it.
        return !now.deskOpen && now.preferences.theme === theme && (first.name === 'set_reading_preferences' || signature(now) === before);
      };
      if (!current()) return conflict;
      const review: ViewReview = { step: first, current };
      if (first.name === 'close_saved_tab') {
        const tab = state.tabs[first.args.index - 1];
        if (!tab) return { failed: true, text: zh ? '没有这个标签页' : 'Tab not found.' };
        const fallback = state.tabs[first.args.index] ?? state.tabs[first.args.index - 2];
        if (!fallback || (tab.tabId === state.activeTabId && !fallback.runtime))
          return { failed: true, text: zh ? '请先打开另一份 PDF，以便关闭后仍能使用助手' : 'Open another PDF first to keep the assistant available.' };
        review.target = { id: tab.documentId, name: tab.docMeta.name, page: tab.currentPage };
      } else if (first.name === 'restore_tab') {
        review.target = lastClosed.get(reader);
        if (!review.target || state.tabs.some(t => t.documentId === review.target?.id))
          return { failed: true, text: zh ? '没有可恢复的助手关闭记录' : 'No assistant-closed tab to restore.' };
      } else if ('uiPercent' in first.args && !(window.lexipdfDesktop?.getZoomFactor && window.lexipdfDesktop.setZoomFactor)) {
        return { failed: true, text: zh ? '界面缩放仅桌面端支持，可使用浏览器缩放' : 'UI zoom requires the desktop app. Try browser zoom.' };
      }
      return { text: zh ? '请确认以下操作' : 'Review this change', review };
    }
    if (first.name === 'get_view_state') return {
      text: describe(state, zh) + (zh ? ' · 共 ' + state.opened?.docMeta.numPages + ' 页' : ' · ' + state.opened?.docMeta.numPages + ' pages'),
    };
    if (first.name === 'list_tabs') {
      const text = state.tabs.map((_, i) => (zh ? '标签页 ' : 'Tab ') + (i + 1)
        + (i === tabIndex ? (zh ? '（当前）' : ' (current)') : '')).join(' · ');
      return { text };
    }
    if (first.name === 'switch_tab' || first.name === 'focus_pane') {
      const { index } = first.args;
      const pane = first.name === 'focus_pane' ? panes[index - 1] : undefined;
      const tab = first.name === 'switch_tab' ? state.tabs[index - 1] : state.tabs.find(t => t.tabId === pane?.tabId);
      if (!tab?.runtime) return { failed: true, text: zh ? '目标不存在或未加载，请先手动打开' : 'Target unavailable. Open it manually first.' };
      if (pane?.id === id) return { text: (zh ? '已聚焦窗格 ' : 'Focused pane ') + index, alreadyFocused: true };
      flushSync(() => { if (pane) reader.focusWindow(pane.id); else void reader.switchTab(tab.tabId); });
      const next = reader.getReaderState();
      if (next.activeTabId !== tab.tabId || (pane && next.activeWindowId !== pane.id)) return conflict;
      const from = state.activeTabId;
      const undo = { label: pane ? (zh ? '回到原窗格' : 'Previous pane') : (zh ? '回到原标签页' : 'Previous tab'), run() {
        const now = reader.getReaderState();
        if (now.deskOpen) return false;
        if (listLeaves(now.windowTree).some(p => p.id === id)) flushSync(() => reader.focusWindow(id));
        if (from && reader.getReaderState().activeTabId !== from) {
          if (!now.tabs.some(t => t.tabId === from)) return false;
          flushSync(() => { void reader.switchTab(from); });
        }
        return true;
      } };
      return { undo, text: (pane ? (zh ? '已聚焦窗格 ' : 'Focused pane ') : (zh ? '已切换至标签页 ' : 'Switched to tab ')) + index };
    }
    if (first.name === 'split_view') {
      if (getRenderBudget().compactTouchUi) return { failed: true, text: zh ? '触控精简布局仅显示一个窗格，请改用桌面布局或直接跳页' : 'Compact touch mode shows one pane. Use desktop layout or jump to a page.' };
      if (isNarrowReaderViewport()) return { failed: true, text: zh ? '请加宽阅读器窗口后再分屏' : 'Widen the reader window before splitting.' };
      if (panes.length >= MAX_WINDOWS) return { failed: true, text: zh ? '窗格已满，请先关闭一个窗格' : 'Close a pane before splitting.' };
      flushSync(() => reader.splitWindow(first.args.direction, id));
      const next = reader.getReaderState();
      const created = next.activeWindowId;
      if (!created || panes.some(p => p.id === created)) return conflict;
      const after = signature(next);
      return { text: (zh ? '已分屏 · 窗格数 ' : 'Split view · Panes ') + listLeaves(next.windowTree).length,
        undo: { label: zh ? '关闭新增窗格' : 'Close the added pane', run() {
          const leaves = listLeaves(reader.getReaderState().windowTree);
          // A pane the reader has since given to another document is theirs now.
          const added = leaves.find(p => p.id === created);
          if (leaves.length < 2 || !added || added.tabId !== state.activeTabId) return false;
          flushSync(() => {
            reader.closeWindow(created);
            if (leaves.some(p => p.id === id)) reader.focusWindow(id);
          });
          const now = reader.getReaderState();
          return !listLeaves(now.windowTree).some(p => p.id === created) && (now.activeWindowId === id || !leaves.some(p => p.id === id));
        } },
        restore() {
          if (signature(reader.getReaderState()) !== after) return false;
          flushSync(() => { reader.closeWindow(created); reader.focusWindow(id); });
          return signature(reader.getReaderState()) === before;
        } };
    }
    const patch: WindowPreferencesPatch = {};
    let page = state.currentPage;
    for (const step of steps) {
      switch (step.name) {
        case 'go_to': page = step.args.page; break;
        case 'set_view_mode': patch.viewMode = step.args.mode; break;
        case 'set_zoom':
          if ('percent' in step.args) {
            patch.fitMode = 'manual';
            patch.scale = step.args.percent / 100;
          } else patch.fitMode = step.args.fit;
          break;
        default: return conflict;
      }
    }
    const originalPage = state.currentPage;
    // The reading line within the page, so an undo returns to the sentence and not to the top of the page.
    const line = reader.getWindowProgress(id, state.activeTabId ?? undefined)?.anchor;
    const anchorY = line?.page === originalPage ? line.y : undefined;
    const original = { fitMode: state.preferences.fitMode, scale: state.effectiveScale, viewMode: state.preferences.viewMode };
    const change = (target: number, preferences: WindowPreferencesPatch, y?: number) => flushSync(() => {
      if (Object.keys(preferences).length) reader.setWindowPreferences(id, preferences);
      if (target !== reader.getReaderState().currentPage) reader.goToPage(target, undefined, undefined, true, id, undefined, y);
    });
    change(page, patch);
    const next = reader.getReaderState();
    const after = signature(next);
    const text = steps.length === 1 && first.name === 'go_to'
      ? (zh ? '已跳至第 ' + next.currentPage + ' 页' : 'Jumped to page ' + next.currentPage + '.')
      : describe(next, zh);
    if (before === after) return { text };
    const moved = steps.some(s => s.name === 'go_to');
    const zoomed = steps.some(s => s.name === 'set_zoom');
    const relaid = steps.some(s => s.name === 'set_view_mode');
    const undo = {
      label: [moved && (zh ? '回到第 ' + originalPage + ' 页' : 'Back to page ' + originalPage), zoomed && (zh ? '恢复缩放' : 'Previous zoom'),
        relaid && (zh ? '恢复页面布局' : 'Previous page layout')].filter(Boolean).join(zh ? '、' : ', '),
      run() {
        const now = reader.getReaderState();
        const pane = listLeaves(now.windowTree).find(p => p.id === id);
        if (now.deskOpen || !pane || pane.tabId !== state.activeTabId) return false;
        flushSync(() => {
          if (zoomed || relaid) reader.setWindowPreferences(id, {
            ...(zoomed && { fitMode: original.fitMode, ...(original.fitMode === 'manual' && { scale: original.scale }) }),
            ...(relaid && { viewMode: original.viewMode }),
          });
          if (moved) reader.goToPage(originalPage, undefined, undefined, true, id, undefined, anchorY);
        });
        // Report what the reader shows now, not what was asked of it.
        const back = listLeaves(reader.getReaderState().windowTree).find(p => p.id === id);
        return !!back && (!moved || back.currentPage === originalPage) && (!relaid || back.viewMode === original.viewMode)
          && (!zoomed || back.fitMode === original.fitMode);
      },
    };
    return { text, undo, restore() {
      if (signature(reader.getReaderState()) !== after) return false;
      change(originalPage, original, anchorY);
      return signature(reader.getReaderState()) === before;
    } };
  };
  return steps => {
    const result = run(steps);
    if (!result.failed) seen = signature(reader.getReaderState());
    return result;
  };
}
