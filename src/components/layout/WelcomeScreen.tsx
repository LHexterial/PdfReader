import { useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { ArrowDownToLine, ArrowRight, BookOpen, Clock3, DatabaseBackup, FileText, FolderOpen, Search, X } from 'lucide-react';
import { MAX_CACHED_PDF_SIZE } from '../../core/storage/db';
import { SAMPLE_TITLE } from '../../core/pdf/sampleTitle';
import { translate, useI18n } from '../../i18n';
import type { ResolvedLocale } from '../../types';
import { useReaderStore } from '../../store/useReaderStore';
import { IconButton } from './controls';

function lastOpenedLabel(lastOpenedAt: number, now: number, locale: ResolvedLocale) {
  if (!Number.isFinite(lastOpenedAt)) return;
  const minutes = Math.max(0, Math.floor((now - lastOpenedAt) / 60_000));
  if (minutes < 1) return translate(locale, 'welcome.justNow');
  const unit = minutes < 60 ? 'minute' : minutes < 1440 ? 'hour' : 'day';
  const count = Math.floor(minutes / (unit === 'minute' ? 1 : unit === 'hour' ? 60 : 1440));
  try {
    return new Intl.RelativeTimeFormat(locale, { numeric: 'auto', style: 'short' }).format(-count, unit);
  } catch {
    const label = translate(locale, `welcome.relative.${unit}.${count === 1 ? 'one' : 'many'}`);
    return translate(locale, 'welcome.relativeAgo', { count, unit: label });
  }
}

export function WelcomeScreen({ openPicker, openBackup, dragging }: {
  openPicker: () => void; openBackup?: () => void; dragging: boolean;
}) {
  const { state, recents, openRecent, openSample, removeRecent, closeDesk } = useReaderStore();
  const { locale, t } = useI18n();
  const [query, setQuery] = useState('');
  const [originalFileId, setOriginalFileId] = useState<string>();
  const recentSearch = useRef<HTMLInputElement>(null);
  const showSearch = recents.length >= 4;
  const needle = showSearch ? query.trim().toLowerCase() : '';
  const matchingRecents = recents.filter(({ name }) => name.toLowerCase().includes(needle));
  const now = Date.now();
  const pickLocalFile = () => {
    setOriginalFileId(undefined);
    openPicker();
  };

  return (
    <main className="welcome-scroll">
      <div className="welcome-shell">
        <section className="welcome-hero" aria-labelledby="welcome-title">
          <div className="welcome-intro">
            <h1 id="welcome-title">{t('welcome.title')}{locale !== 'zh-CN' && <span>.</span>}</h1>
            <p>{t('welcome.subtitle')}</p>
            <div className="welcome-actions">
              {state.deskOpen && state.activeTabId && <button type="button" className="button secondary" onClick={closeDesk}>
                <ArrowRight /> {t('welcome.resumeCurrent')}
              </button>}
              <button type="button" className="button primary" onClick={pickLocalFile}><FolderOpen /> {t('welcome.openLocal')}</button>
              <button type="button" className="button secondary" onClick={() => void openSample()}><BookOpen /> {t('welcome.openSample')}</button>
              {openBackup && <button type="button" className="button secondary" aria-haspopup="dialog" onClick={openBackup}>
                <DatabaseBackup /> {t('backup.title')}
              </button>}
            </div>
            <button type="button" className="drop-target" data-dragging={dragging} onClick={pickLocalFile}>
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
            {showSearch && <div className="search-field recent-search">
              <Search />
              <input type="search" ref={recentSearch} aria-label={t('welcome.searchRecents')}
                placeholder={t('welcome.searchRecents')} value={query} onChange={(event) => setQuery(event.target.value)} />
              {query && <IconButton label={t('nav.clearSearch')} onClick={() => {
                setQuery('');
                recentSearch.current?.focus();
              }}><X /></IconButton>}
            </div>}
          </div>
          {recents.length === 0 ? <div className="recent-empty">
            <span className="recent-icon"><Clock3 /></span>
            <div><h3>{t('welcome.noRecentsTitle')}</h3><p>{t('welcome.noRecentsBody')}</p></div>
          </div> : matchingRecents.length === 0 ? <p className="recent-empty recent-search-empty" role="status">
            {t('welcome.noMatchingRecents')}
          </p> : <ul className="recent-grid">
            {matchingRecents.map((meta) => (
              <li key={meta.id} className="recent-card">
                <button type="button" className="recent-open" onClick={() => {
                  if (meta.size > MAX_CACHED_PDF_SIZE) {
                    // Commit the notice before opening the native picker from this click.
                    flushSync(() => setOriginalFileId(meta.id));
                    openPicker();
                  } else {
                    setOriginalFileId(undefined);
                    void openRecent(meta);
                  }
                }} aria-label={t('welcome.resumeAria', { name: meta.name, page: meta.lastPage })}>
                  <span className="recent-icon"><FileText /></span>
                  <span className="recent-text">
                    <strong title={meta.name}>{meta.name}</strong>
                    <small>{[t('welcome.pageOf', { page: meta.lastPage, total: meta.numPages }),
                      lastOpenedLabel(meta.lastOpenedAt, now, locale)].filter(Boolean).join(' · ')}
                      {meta.size > MAX_CACHED_PDF_SIZE && t('welcome.originalRequired')}</small>
                  </span>
                </button>
                <IconButton label={t('welcome.removeRecent', { name: meta.name })} onClick={() => removeRecent(meta.id)}><X /></IconButton>
                <progress className="recent-progress" aria-label={t('welcome.progressAria', { name: meta.name })}
                  max={1} value={Math.min(1, Math.max(0, meta.lastPage / Math.max(1, meta.numPages)))} />
                {originalFileId === meta.id && <p className="recent-notice" role="status">
                  {t('welcome.uncachedNotice', { name: meta.name })}
                </p>}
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
          <div className="mini-masthead">{t('welcome.sampleMasthead')}</div>
          <div className="mini-title">{t('welcome.sampleTitleFirstLine')}<br />{t('welcome.sampleTitleSecondLine')}</div>
          <div className="mini-deck">{t('welcome.sampleDeck')}</div>
          <div className="mini-figure"><i /><i /><i /></div>
          <div className="mini-chapter">{t('welcome.sampleChapter')}</div>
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
