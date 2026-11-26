import { Bookmark, Languages, StickyNote, X } from 'lucide-react';
import { useReaderStore } from '../../store/useReaderStore';
import type { OpenDocument } from '../../store/readerState';
import { formatBytes } from '../../utils/format';
import { TranslatePanel } from '../translation/TranslatePanel';
import { IconButton, SegmentedTabs } from './controls';

const tabs = [
  { id: 'translate', label: 'Translate', icon: <Languages /> },
  { id: 'annotations', label: 'Notes', icon: <StickyNote /> },
  { id: 'vocab', label: 'Vocabulary', icon: <Bookmark /> },
] as const;

const empty = {
  annotations: { Icon: StickyNote, title: 'Document notes', copy: 'Your highlights and margin notes will appear here.' },
  vocab: { Icon: Bookmark, title: 'Vocabulary', copy: 'Your saved words will appear here as you build your vocabulary.' },
};

export function RightInspector({ opened }: { opened: OpenDocument }) {
  const { state, setRightTab, setPreferences } = useReaderStore();
  const { currentPage, rightTab } = state;
  const { name, numPages, size } = opened.docMeta;
  const entry = rightTab === 'translate' ? undefined : empty[rightTab];
  return (
    <aside className="reader-sidebar right-inspector" id="reader-inspector" aria-label="Reader inspector">
      <div className="sidebar-head">
        <div className="sidebar-title"><h2>Inspector</h2>
          <IconButton className="narrow-panel-close" label="Close inspector"
            onClick={() => setPreferences({ rightInspectorOpen: false })}><X /></IconButton>
        </div>
        <SegmentedTabs name="inspector" tabs={tabs} active={rightTab} setTab={setRightTab} />
      </div>
      <div className="inspector-body sidebar-content">
        <div id="inspector-panel" role="tabpanel" aria-labelledby={`inspector-tab-${rightTab}`}
          className={entry ? 'panel-empty inspector-empty' : 'inspector-translate'} key={rightTab}>
          {entry ? <>
            <span className="panel-icon"><entry.Icon /></span>
            <h3>{entry.title}</h3>
            <p>{entry.copy}</p>
          </> : <TranslatePanel />}
        </div>
        <section className="document-details" aria-labelledby="document-details-title">
          <h3 id="document-details-title">Document details</h3>
          <p className="details-name" title={name}>{name}</p>
          <dl><dt>Pages</dt><dd>{numPages}</dd><dt>File size</dt><dd>{formatBytes(size)}</dd></dl>
          <div className="reading-progress">
            <span>Reading progress</span><span>{currentPage} / {numPages}</span>
            <progress aria-label="Reading progress" max={numPages} value={currentPage} />
          </div>
        </section>
      </div>
    </aside>
  );
}
