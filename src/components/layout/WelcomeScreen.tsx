import { ArrowDownToLine, ArrowRight, BookOpen, Clock3, DatabaseBackup, FileText, FolderOpen, X } from 'lucide-react';
import { MAX_CACHED_PDF_SIZE } from '../../core/storage/db';
import { SAMPLE_TITLE } from '../../core/pdf/sampleTitle';
import { useI18n } from '../../i18n';
import { useReaderStore } from '../../store/useReaderStore';
import { IconButton } from './controls';

export function WelcomeScreen({ openPicker, openBackup, dragging }: {
  openPicker: () => void; openBackup?: () => void; dragging: boolean;
}) {
  const { state, recents, openRecent, openSample, removeRecent, closeDesk } = useReaderStore();
  const { t } = useI18n();

  return (
    <main className="welcome-scroll">
      <div className="welcome-shell">
        <section className="welcome-hero" aria-labelledby="welcome-title">
          <div className="welcome-intro">
            <h1 id="welcome-title">{t('welcome.title')}<span>.</span></h1>
            <p>{t('welcome.subtitle')}</p>
            <div className="welcome-actions">
              {state.deskOpen && state.opened && <button type="button" className="button secondary" onClick={closeDesk}>
                <ArrowRight /> {t('welcome.resumeCurrent')}
              </button>}
              <button type="button" className="button primary" onClick={openPicker}><FolderOpen /> {t('welcome.openLocal')}</button>
              <button type="button" className="button secondary" onClick={() => void openSample()}><BookOpen /> {t('welcome.openSample')}</button>
              {openBackup && <button type="button" className="button secondary" aria-haspopup="dialog" onClick={openBackup}>
                <DatabaseBackup /> {t('backup.title')}
              </button>}
            </div>
            <button type="button" className="drop-target" data-dragging={dragging} onClick={openPicker}>
              <span className="drop-symbol"><ArrowDownToLine /></span>
              <span><strong>{t('welcome.dropTitle')}</strong><small>{t('welcome.dropSubtitle')}</small></span>
            </button>
          </div>
          <SamplePreview open={() => void openSample()} />
        </section>

        <section className="recents" aria-labelledby="recents-title">
          <div className="section-heading">
            <h2 id="recents-title">{t('welcome.recentHeading')}</h2>
            {recents.length > 0 && <span className="recent-count">
              {t(recents.length === 1 ? 'welcome.docCountSingle' : 'welcome.docCountPlural', { count: recents.length })}
            </span>}
          </div>
          {recents.length === 0 ? <div className="recent-empty">
            <span className="recent-icon"><Clock3 /></span>
            <div><h3>{t('welcome.noRecentsTitle')}</h3><p>{t('welcome.noRecentsBody')}</p></div>
          </div> : <ul className="recent-grid">
            {recents.map((meta) => (
              <li key={meta.id} className="recent-card">
                <button type="button" className="recent-open" onClick={() => {
                  if (meta.size > MAX_CACHED_PDF_SIZE) openPicker();
                  else void openRecent(meta);
                }} aria-label={t('welcome.resumeAria', { name: meta.name, page: meta.lastPage })}>
                  <span className="recent-icon"><FileText /></span>
                  <span className="recent-text">
                    <strong title={meta.name}>{meta.name}</strong>
                    <small>{t('welcome.pageOf', { page: meta.lastPage, total: meta.numPages })}
                      {meta.size > MAX_CACHED_PDF_SIZE && t('welcome.originalRequired')}</small>
                  </span>
                </button>
                <IconButton label={t('welcome.removeRecent', { name: meta.name })} onClick={() => removeRecent(meta.id)}><X /></IconButton>
              </li>
            ))}
          </ul>}
        </section>
      </div>
    </main>
  );
}

function SamplePreview({ open }: { open: () => void }) {
  const { t } = useI18n();
  return (
    <button type="button" className="sample-preview" onClick={open} aria-label={t('welcome.sampleAria', { title: SAMPLE_TITLE })}>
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
        <span><strong>{t('welcome.sampleBadge')}</strong><small>{t('welcome.sampleMeta')}</small></span>
        <span className="sample-arrow"><ArrowRight /></span>
      </div>
    </button>
  );
}
