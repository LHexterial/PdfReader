import { BookType, Download, Highlighter, LoaderCircle, MousePointer2, Sparkles, SquareDashed, StickyNote } from 'lucide-react';
import { useI18n } from '../../i18n';
import type { MessageKey } from '../../i18n';
import { useAnnotationActions, useAnnotationStore } from '../../store/useAnnotationStore';
import { useVocabActions, useVocabStore } from '../../store/useVocabStore';
import type { OpenDocument } from '../../store/readerState';
import type { AnnotationTool } from '../../types';
import { IconButton, Popover } from '../layout/controls';

const tools: readonly { id: AnnotationTool; key: MessageKey; Icon: typeof MousePointer2 }[] = [
  { id: 'select', key: 'annot.toolSelect', Icon: MousePointer2 },
  { id: 'area', key: 'annot.toolArea', Icon: SquareDashed },
  { id: 'area-ai', key: 'phase7.areaTool', Icon: Sparkles },
  { id: 'note', key: 'annot.toolNote', Icon: StickyNote },
];

export function AnnotationTools({ opened }: { opened: OpenDocument }) {
  const { t } = useI18n();
  const { activeTool, ready, exporting, exportFeedback, error } = useAnnotationStore();
  const annotations = useAnnotationActions();
  const { showInlineGloss } = useVocabStore();
  const vocab = useVocabActions();
  const toggleGloss = () => vocab.setInlineGloss(!showInlineGloss);
  const exportPdf = () => void annotations.exportPdf(opened);
  const ExportIcon = exporting ? LoaderCircle : Download;
  const status = exporting ? t('annot.exportingPdf') : exportFeedback ? t(exportFeedback) : error;

  return <div className="top-annotation-tools">
    <div className="wide-annotation-tools" role="group" aria-label={t('annot.toolsGroup')}>
      {tools.map(({ id, key, Icon }) => <IconButton key={id} label={t(key)} disabled={!ready}
        aria-pressed={activeTool === id} onClick={() => annotations.setTool(id)}><Icon /></IconButton>)}
      <span className="toolbar-divider" aria-hidden="true" />
      <IconButton label={t('annot.inlineGloss')} aria-pressed={showInlineGloss} onClick={toggleGloss}><BookType /></IconButton>
      <IconButton label={t('annot.exportPdf')} disabled={!ready || exporting} onClick={exportPdf}>
        <ExportIcon className={exporting ? 'spinner' : undefined} />
      </IconButton>
      <span className="toolbar-divider" aria-hidden="true" />
    </div>
    <Popover label={t('annot.toolsGroup')} className="compact-annotation-tools"
      trigger={<Highlighter data-active={activeTool !== 'select' || showInlineGloss} />}>
      {(dismiss) => <>
        {tools.map(({ id, key, Icon }) => <button type="button" key={id} disabled={!ready}
          aria-pressed={activeTool === id} onClick={() => { annotations.setTool(id); dismiss(); }}><Icon />{t(key)}</button>)}
        <button type="button" aria-pressed={showInlineGloss} onClick={() => { toggleGloss(); dismiss(); }}>
          <BookType /> {t('annot.inlineGloss')}
        </button>
        <button type="button" disabled={!ready || exporting} onClick={() => { exportPdf(); dismiss(); }}>
          <ExportIcon /> {t('annot.exportPdf')}
        </button>
      </>}
    </Popover>
    {status && <div className="annotation-export-status" role="status" key={status}>{status}</div>}
  </div>;
}
