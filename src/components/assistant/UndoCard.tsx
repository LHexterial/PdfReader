import { useRef, useState } from 'react';
import type { Exchange } from '../../core/assistant/chat';
import { useI18n } from '../../i18n';
import type { ChatSession } from '../../store/chatSession';
import { useReaderActions } from '../../store/useReaderStore';
import { ProofSheet } from './ProofSheet';
import { chatLabels } from './labels';

/** What an undo would take away, before it does. */
export function UndoCard({ chat, turn, settled }: { chat: ChatSession; turn: Exchange; settled: (outcome: string) => void }) {
  const { locale } = useI18n();
  const copy = chatLabels[locale];
  const reader = useReaderActions();
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const { views, items, run } = turn.undoReview!;
  return <ProofSheet title={copy.undoTitle} count={items.length ? String(items.length) : undefined}>
    <ol className="proof-items">
      {items.map(({ label, page, quote, text, color }, i) => <li className="proof-item" data-color={color} key={i}>
        <div className="proof-row">
          <span className="proof-kind">{color && <span className="annotation-color-dot" aria-hidden="true" />}<span>{label}</span></span>
          <span className="outline-leader" aria-hidden="true" />
          <button type="button" className="page-cite" onClick={() => reader.goToPage(page)}>p. {page}</button>
        </div>
        {quote && <blockquote dir="auto">{quote}</blockquote>}
        {text && <p dir="auto">{text}</p>}
      </li>)}
      {views.map((label, i) => <li className="proof-item" key={'v' + i}><div className="proof-row"><span className="proof-kind">{label}</span></div></li>)}
    </ol>
    <p className="proof-note">{copy.undoKeeps}</p>
    <footer className="proof-foot">
      <button type="button" className="button proof-dismiss" disabled={busy} onClick={() => {
        chat.resolveUndo(turn, copy.undoCancelled);
        chat.settle(turn.messageId, 'The user kept everything. Nothing was undone.', false);
      }}>{copy.cancel}</button>
      <button type="button" className="button primary" disabled={busy} onClick={async () => {
        if (lock.current) return;
        lock.current = true;
        setBusy(true);
        const { ok, text } = await run();
        chat.resolveUndo(turn, text, ok);
        if (ok) settled(text);
      }}>{copy.undoConfirm}</button>
    </footer>
  </ProofSheet>;
}
