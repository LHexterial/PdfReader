import { useEffect, useState } from 'react';
import { ChevronDown, Undo2 } from 'lucide-react';
import { autoHighlightHistory, undoAutoHighlights } from '../../core/storage/assistantBatch';
import { useAnnotationActions } from '../../store/useAnnotationStore';
import { useI18n } from '../../i18n';
import type { ChatSession } from '../../store/chatSession';
import type { Exchange } from '../../core/assistant/chat';

export function HighlightRecovery({ chat, documentId, last }: {
  chat: ChatSession; documentId: string; last?: Exchange;
}) {
  const { locale } = useI18n();
  const zh = locale === 'zh-CN';
  const actions = useAnnotationActions();
  const [rows, setRows] = useState<Awaited<ReturnType<typeof autoHighlightHistory>>>([]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const error = zh ? '无法恢复自动高亮记录' : 'Could not recover automatic highlights';
  // An undo asked for in the chat changes an earlier turn, not the last one.
  const applied = chat.getSnapshot().turns.filter(turn => turn.autoApplied && turn.appliedBatch).length;
  useEffect(() => {
    let live = true;
    void autoHighlightHistory(documentId).then(async items => {
      if (!live) return;
      setRows(items);
      if (last?.autoApplied) await actions.reload();
    }).catch(() => { if (live) setNotice(error); });
    return () => { live = false; };
  }, [documentId, actions, error, last?.autoApplied, last?.messageId, last?.appliedBatch, applied]);
  async function undo(id: string) {
    setBusy(true);
    try {
      await actions.flushComments(documentId);
      const conflicts = await undoAutoHighlights(documentId, id);
      setRows(items => items.filter(item => item.id !== id));
      chat.batchStatus(id, 0);
      setNotice(conflicts ? (zh ? `已保留 ${conflicts} 条手动修改的高亮` : `Kept edited highlights · ${conflicts}`)
        : (zh ? '已撤销自动高亮' : 'Automatic highlights undone'));
      await actions.reload();
    } catch { setNotice(error); }
    finally { setBusy(false); }
  }
  return <>
    {!!rows.length && <details className="chat-recovery">
      <summary>{zh ? '自动高亮记录' : 'Automatic highlights'} · {rows.length}<ChevronDown aria-hidden="true" /></summary>
      <div className="chat-recovery-rows scroll-area">{rows.map(row => <button key={row.id} type="button" disabled={busy}
        onClick={() => void undo(row.id)}><Undo2 aria-hidden="true" />
        <span>{zh ? '撤销本批' : 'Undo batch'} · {row.itemIds?.length}</span>
        <time>{new Date(row.appliedAt).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' })}</time>
      </button>)}</div>
    </details>}
    {notice && <p role="status" className="chat-notice">{notice}</p>}
  </>;
}
