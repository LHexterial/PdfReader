import { useState } from 'react';
import { Revise } from '../icons/ask';
import { editableBlock, type RevisionTarget } from '../../core/assistant/revision';
import type { Block, NotebookPage } from '../../core/notebook/model';
import { useI18n } from '../../i18n';
import { createChatSession } from '../../store/chatSession';
import { useAnnotationActions } from '../../store/useAnnotationStore';
import { useReaderActions } from '../../store/useReaderStore';
import { useOptionalTranslationActions } from '../../store/useTranslationStore';
import type { AnnotationRecord } from '../../types';
import { IconButton } from '../layout/controls';
import { chatLabels } from './labels';

type Props = { note: AnnotationRecord } | { page: NotebookPage; block: Block };

export function RevisionButton(props: Props & { onOpen?: () => void }) {
  const { locale } = useI18n();
  const copy = chatLabels[locale];
  const translations = useOptionalTranslationActions();
  const reader = useReaderActions();
  const annotations = useAnnotationActions();
  const [error, setError] = useState(false);
  if (!translations || ('block' in props && (!editableBlock(props.block) || !props.block.text.trim()))) return null;

  async function stage() {
    const doc = reader.getOpenedDocument();
    if (!doc || !translations) return;
    const documentId = doc.docMeta.id;
    setError(false);
    const chat = translations.chats.get(documentId) ?? createChatSession(documentId);
    translations.chats.set(documentId, chat);
    await chat.loaded;
    let target: RevisionTarget;
    if ('note' in props) {
      await annotations.flushComments(documentId);
      const note = annotations.getSnapshot().annotations.find(a => a.id === props.note.id);
      if (!note || note.documentId !== documentId || !note.comment.trim()) return setError(true);
      target = { documentId, instance: doc.instance, id: note.id, text: note.comment, updatedAt: note.updatedAt };
    } else {
      const { block, page } = props;
      if (page.documentId && page.documentId !== documentId) return setError(true);
      target = { documentId, instance: doc.instance, id: block.id, text: block.text, updatedAt: block.updatedAt,
        notebook: { pageId: page.id, documentId: page.documentId, kind: block.kind } };
    }
    if (reader.getOpenedDocument()?.instance !== doc.instance) return;
    chat.revise(target);
    reader.setRightTab('ask', true, true);
    props.onOpen?.();
  }

  return <>
    <IconButton label={'note' in props ? copy.reviseComment : copy.reviseBlock}
      onClick={() => void stage().catch(() => setError(true))}><Revise /></IconButton>
    {error && <small role="alert">{copy.unavailable}</small>}
  </>;
}
