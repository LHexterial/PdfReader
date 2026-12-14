import { useEffect } from 'react';
import { useI18n } from '../../i18n';
import { openGlossary } from '../../store/glossaryView';
import { useOptionalReaderSelector } from '../../store/useReaderStore';

export function GlossaryUsedNote({ termIds, documentId }: {
  termIds: readonly string[];
  documentId?: string;
}) {
  const { t } = useI18n();
  const activeDocumentId = useOptionalReaderSelector((s) => s?.state.opened?.docMeta.id);
  const targetDocId = documentId ?? activeDocumentId;
  useEffect(() => {
    void import('../layout/glossary.css');
  }, []);
  if (!termIds.length) return null;
  return <button type="button" className="glossary-used hit"
    aria-label={t('glossary.usedAria', { count: termIds.length })}
    onClick={() => openGlossary({ documentId: targetDocId, termIds: [...termIds] })}>
    {t('glossary.used')}
  </button>;
}
