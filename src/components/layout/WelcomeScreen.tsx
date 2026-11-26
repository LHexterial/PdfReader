import { ArrowDownToLine, ArrowRight, BookOpen, Clock3, FileText, FolderOpen, X } from 'lucide-react';
import { MAX_CACHED_PDF_SIZE } from '../../core/storage/db';
import { SAMPLE_TITLE } from '../../core/pdf/sampleTitle';
import { useReaderStore } from '../../store/useReaderStore';
import { IconButton } from './controls';

export function WelcomeScreen({ openPicker, dragging }: { openPicker: () => void; dragging: boolean }) {
  const { recents, openRecent, openSample, removeRecent } = useReaderStore();

  return (
    <main className="welcome-scroll">
      <div className="welcome-shell">
        <section className="welcome-hero" aria-labelledby="welcome-title">
          <div className="welcome-intro">
            <h1 id="welcome-title">Your reading desk<span>.</span></h1>
            <p>Open a PDF and settle into the page. Your documents stay on this device.</p>
            <div className="welcome-actions">
              <button type="button" className="button primary" onClick={openPicker}><FolderOpen /> Open local PDF</button>
              <button type="button" className="button secondary" onClick={() => void openSample()}><BookOpen /> Open sample</button>
            </div>
            <button type="button" className="drop-target" data-dragging={dragging} onClick={openPicker}>
              <span className="drop-symbol"><ArrowDownToLine /></span>
              <span><strong>Drop a PDF here</strong><small>or anywhere on your desk</small></span>
            </button>
          </div>
          <SamplePreview open={() => void openSample()} />
        </section>

        <section className="recents" aria-labelledby="recents-title">
          <div className="section-heading">
            <h2 id="recents-title">Recent reading</h2>
            {recents.length > 0 && <span className="recent-count">{recents.length} {recents.length === 1 ? 'document' : 'documents'}</span>}
          </div>
          {recents.length === 0 ? <div className="recent-empty">
            <span className="recent-icon"><Clock3 /></span>
            <div><h3>No recent documents</h3><p>Open a PDF to start your reading history.</p></div>
          </div> : <ul className="recent-grid">
            {recents.map((meta) => (
              <li key={meta.id} className="recent-card">
                <button type="button" className="recent-open" onClick={() => {
                  if (meta.size > MAX_CACHED_PDF_SIZE) openPicker();
                  else void openRecent(meta);
                }} aria-label={`Resume ${meta.name}, page ${meta.lastPage}`}>
                  <span className="recent-icon"><FileText /></span>
                  <span className="recent-text">
                    <strong title={meta.name}>{meta.name}</strong>
                    <small>Page {meta.lastPage} of {meta.numPages}
                      {meta.size > MAX_CACHED_PDF_SIZE && ' · Original file required'}</small>
                  </span>
                </button>
                <IconButton label={`Remove ${meta.name} from recent reading`} onClick={() => removeRecent(meta.id)}><X /></IconButton>
              </li>
            ))}
          </ul>}
        </section>
      </div>
    </main>
  );
}

function SamplePreview({ open }: { open: () => void }) {
  return (
    <button type="button" className="sample-preview" onClick={open} aria-label={`Open sample preview, ${SAMPLE_TITLE}`}>
      <div className="sample-illustration" aria-hidden="true">
        <div className="sample-back-page" />
        <div className="sample-front-page">
          <div className="mini-masthead">LEXIPDF / READER EDITION</div>
          <div className="mini-title">The Architecture of Modern<br />Document Intelligence</div>
          <div className="mini-deck">A field guide to how machines make sense of pages.</div>
          <div className="mini-figure"><i /><i /><i /></div>
          <div className="mini-chapter">A document is a system</div>
          <div className="mini-lines"><i /><i /><i /></div>
        </div>
      </div>
      <div className="sample-caption">
        <span><strong>Built-in sample</strong><small>Technology essay · 4 pages</small></span>
        <span className="sample-arrow"><ArrowRight /></span>
      </div>
    </button>
  );
}
