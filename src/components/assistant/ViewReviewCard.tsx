import { useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import type { Exchange } from '../../core/assistant/chat';
import { book, flushNotebook } from '../../core/notebook/storage';
import { readerStorage } from '../../core/storage/db';
import { useI18n } from '../../i18n';
import type { ChatSession } from '../../store/chatSession';
import { useAnnotationActions } from '../../store/useAnnotationStore';
import { useReaderActions } from '../../store/useReaderStore';
import { useTranslationActions } from '../../store/useTranslationStore';
import { ProofSheet } from './ProofSheet';
import { chatLabels } from './labels';
import { logStep } from './journal';
import { lastClosed } from './readerView';

function hasDraft(session?: ChatSession) {
  const state = session?.getSnapshot();
  if (!state) return false;
  const last = state.turns.at(-1);
  return state.draft || state.loading || state.attachment || state.revision || state.storageError ||
    last?.state === 'pending' || (!last?.cancelled && ((last?.proposal && !last.appliedId) ||
      (last?.batch && !last.appliedBatch) || (last?.revisionTarget && !last.revisionStatus)));
}

export function ViewReviewCard({ chat, turn, settled }: { chat: ChatSession; turn: Exchange; settled: (outcome: string) => void }) {
  const reader = useReaderActions();
  const annotations = useAnnotationActions();
  const { chats } = useTranslationActions();
  const { locale } = useI18n();
  const zh = locale === 'zh-CN';
  const copy = chatLabels[locale];
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const review = turn.viewReview!;
  const { step, target } = review;
  const label = step.name === 'set_reading_preferences'
    ? 'theme' in step.args
      ? (zh ? { light: '浅色主题', dark: '深色主题', sepia: '护眼主题' }[step.args.theme] : step.args.theme + ' theme')
      : (zh ? '界面缩放 ' : 'UI zoom ') + step.args.uiPercent + '%'
    : (step.name === 'close_saved_tab' ? (zh ? '关闭' : 'Close') : (zh ? '恢复' : 'Restore')) +
      ' · ' + target?.name + ' · ' + (zh ? '第 ' + target?.page + ' 页' : 'Page ' + target?.page);
  const finish = (text: string, restore?: Exchange['restoreView']) => chat.resolveViewReview(turn, text, restore);
  // Later steps go on only from a change that really happened.
  const succeed = (text: string, restore?: Exchange['restoreView']) => { finish(text, restore); settled(text); };
  const conflict = zh ? '视图或授权已变化，请重新发送指令' : 'View or access changed. Send the request again.';
  function current(opening = false) {
    const state = chat.getSnapshot();
    return state.turns.at(-1) === turn && state.contextStart < state.turns.length &&
      (!state.readOnly || (state.fullUntil ?? 0) > Date.now()) &&
      (opening || !reader.getReaderState().loading) && review.current();
  }
  async function apply() {
    if (!current()) return finish(conflict);
    if (step.name === 'set_reading_preferences') {
      if ('theme' in step.args) {
        const { theme } = step.args;
        const previous = reader.getReaderState().preferences.theme;
        flushSync(() => reader.setPreferences({ theme }));
        logStep(reader, turn.task, { kind: 'view', label: zh ? '恢复原主题' : 'Previous theme', undo() {
          flushSync(() => reader.setPreferences({ theme: previous }));
          return { undone: 1 };
        } });
        return succeed(zh ? '已应用' + label : 'Applied ' + label, () => {
          if (reader.getReaderState().preferences.theme !== theme) return false;
          flushSync(() => reader.setPreferences({ theme: previous }));
          return true;
        });
      }
      const factor = step.args.uiPercent / 100;
      const desktop = window.lexipdfDesktop;
      const previous = await desktop?.getZoomFactor?.();
      if (previous === undefined || !current()) return finish(conflict);
      if (await desktop?.setZoomFactor?.(factor) !== factor) throw new Error();
      logStep(reader, turn.task, { kind: 'view', label: zh ? '恢复界面缩放' : 'Previous UI zoom',
        undo: async () => ({ undone: await desktop?.setZoomFactor?.(previous) === previous ? 1 : 0 }) });
      return succeed(zh ? '已应用' + label : 'Applied ' + label, async () => {
        if (await desktop?.getZoomFactor?.() !== factor) return false;
        const state = chat.getSnapshot();
        if (!state.turns.at(-1)?.restoreView || state.contextStart >= state.turns.length ||
          (state.readOnly && (state.fullUntil ?? 0) <= Date.now())) return false;
        return await desktop?.setZoomFactor?.(previous) === previous;
      });
    }
    if (!target) return finish(conflict);
    const { id, page } = target;
    const blocked = () => {
      const a = annotations.getSnapshot();
      return hasDraft(chats.get(id)) || book.getSnapshot().error || a.exporting || a.importingNative ||
        (a.documentId === id && (!a.ready || a.error || a.editingId || a.activePopover));
    };
    const closing = step.name === 'close_saved_tab';
    const unsaved = zh ? '请先完成编辑、保存或清除草稿，再关闭标签页' : 'Finish editing, save changes or clear drafts before closing.';
    if (closing && blocked()) return finish(unsaved);
    const [meta, bytes, { sha256 }] = await Promise.all([
      readerStorage.getDocument(id), readerStorage.getDocumentBytes(id), import('../../utils/sha256'),
    ]);
    if (!meta || !bytes?.length || bytes.length !== meta.size || await sha256(bytes) !== id)
      return finish(zh ? '无法验证本地 PDF 缓存，请重新打开原文件' : 'Cannot verify the cached PDF. Reopen the original file.');
    if (!current()) return finish(conflict);
    if (!closing) {
      if (lastClosed.get(reader) !== target) return finish(conflict);
      const opened = await reader.openRecent(meta, { page }, async (activate, signal) => {
        if (!signal?.aborted && current(true) && lastClosed.get(reader) === target) activate();
      });
      if (!opened) return finish(conflict);
      lastClosed.delete(reader);
      return finish(zh ? '已恢复标签页' : 'Tab restored');
    }
    await Promise.all([reader.flushProgress(), chats.get(id)?.flush(), annotations.flushComments(id), flushNotebook()]);
    if (!current()) return finish(conflict);
    if (blocked()) return finish(unsaved);
    const tab = reader.getReaderState().tabs.find(t => t.documentId === id);
    if (!tab || tab.currentPage !== page) return finish(conflict);
    flushSync(() => reader.closeTab(tab.tabId));
    if (reader.getReaderState().tabs.some(t => t.tabId === tab.tabId)) return finish(conflict);
    lastClosed.set(reader, target);
    finish(zh ? '已关闭标签页，可发送“恢复最近关闭的标签页”' : 'Tab closed. Send “Restore last tab” to reopen it.');
  }
  return <ProofSheet title={copy.reviewChange}>
    <p className="proof-change">{label}</p>
    <footer className="proof-foot">
      <button type="button" className="button proof-dismiss" disabled={busy}
        onClick={() => {
          finish(zh ? '已取消操作' : 'Change cancelled');
          chat.settle(turn.messageId, 'The user cancelled the setting.', false);
        }}>{copy.cancel}</button>
      <button type="button" className="button primary" disabled={busy} onClick={() => {
        if (lock.current) return;
        lock.current = true;
        setBusy(true);
        void apply().catch(() => finish(zh ? '操作未完成，请检查本地存储和阅读器状态' : 'Could not complete the change. Check storage and reader state.'));
      }}>{copy.confirmChange}</button>
    </footer>
  </ProofSheet>;
}
