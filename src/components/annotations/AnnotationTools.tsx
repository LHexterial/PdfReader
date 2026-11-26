import { BookType, Download, Highlighter, LoaderCircle, MousePointer2, SquareDashed, StickyNote } from 'lucide-react';
import { useAnnotationActions, useAnnotationStore } from '../../store/useAnnotationStore';
import { useVocabActions, useVocabStore } from '../../store/useVocabStore';
import type { OpenDocument } from '../../store/readerState';
import { IconButton, Popover } from '../layout/controls';

const tools = [
  { id: 'select', label: 'Select text', Icon: MousePointer2 },
  { id: 'area', label: 'Draw area annotation', Icon: SquareDashed },
  { id: 'note', label: 'Place sticky note', Icon: StickyNote },
] as const;

export function AnnotationTools({ opened }: { opened: OpenDocument }) {
  const { activeTool, ready, exporting, exportFeedback, error } = useAnnotationStore();
  const annotations = useAnnotationActions();
  const { showInlineGloss } = useVocabStore();
  const vocab = useVocabActions();
  const toggleGloss = () => vocab.setInlineGloss(!showInlineGloss);
  const exportPdf = () => void annotations.exportPdf(opened);
  const ExportIcon = exporting ? LoaderCircle : Download;
  const status = exporting ? 'Exporting annotated PDF…' : exportFeedback ?? error;

  return <div className="top-annotation-tools">
    <div className="wide-annotation-tools" role="group" aria-label="Annotation tools">
      {tools.map(({ id, label, Icon }) => <IconButton key={id} label={label} disabled={!ready}
        aria-pressed={activeTool === id} onClick={() => annotations.setTool(id)}><Icon /></IconButton>)}
      <span className="toolbar-divider" aria-hidden="true" />
      <IconButton label="Inline word gloss" aria-pressed={showInlineGloss} onClick={toggleGloss}><BookType /></IconButton>
      <IconButton label="Export annotated PDF" disabled={!ready || exporting} onClick={exportPdf}>
        <ExportIcon className={exporting ? 'spinner' : undefined} />
      </IconButton>
      <span className="toolbar-divider" aria-hidden="true" />
    </div>
    <Popover label="Annotation tools" className="compact-annotation-tools"
      trigger={<Highlighter data-active={activeTool !== 'select' || showInlineGloss} />}>
      {(dismiss) => <>
        {tools.map(({ id, label, Icon }) => <button type="button" key={id} disabled={!ready}
          aria-pressed={activeTool === id} onClick={() => { annotations.setTool(id); dismiss(); }}><Icon />{label}</button>)}
        <button type="button" aria-pressed={showInlineGloss} onClick={() => { toggleGloss(); dismiss(); }}>
          <BookType /> Inline word gloss
        </button>
        <button type="button" disabled={!ready || exporting} onClick={() => { exportPdf(); dismiss(); }}>
          <ExportIcon /> Export annotated PDF
        </button>
      </>}
    </Popover>
    {status && <div className="annotation-export-status" role="status" key={status}>{status}</div>}
  </div>;
}
