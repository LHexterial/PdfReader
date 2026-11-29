import { useEffect, useRef } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { translationSourceLabel, useI18n } from '../../i18n';
import { isNarrowReaderViewport } from '../../platform/runtime';
import type { OpenDocument } from '../../store/readerState';
import { useReaderActions, useReaderSelector } from '../../store/useReaderStore';
import { useTranslationActions, useTranslationState } from '../../store/useTranslationStore';

export function PageBilingualPanel({ opened, pageNumber: requestedPage }: { opened: OpenDocument; pageNumber?: number }) {
  const { t, locale } = useI18n();
  const { goToPage, setPreferences } = useReaderActions();
  const pageNumber = useReaderSelector(({ state }) => requestedPage ?? state.currentPage);
  const store = useTranslationActions();
  const { bilingualPageKey, paragraphs, paragraphTranslations, bilingualLoading, bilingualRunning, bilingualError } =
    useTranslationState();
  const isCurrentPage = bilingualPageKey === JSON.stringify([opened.docMeta.id, pageNumber]);
  const previousPage = useRef<{ opened: OpenDocument; pageNumber: number } | undefined>(undefined);

  useEffect(() => {
    const previous = previousPage.current;
    previousPage.current = { opened, pageNumber };
    const load = () => { void store.loadPageParagraphs(opened, pageNumber); };
    if (previous?.opened === opened && previous.pageNumber !== pageNumber) {
      const timer = window.setTimeout(load, 180);
      return () => window.clearTimeout(timer);
    }
    load();
  }, [opened, pageNumber, store]);
  useEffect(() => store.stopBilingual, [store]);

  const loading = !isCurrentPage || bilingualLoading;
  const complete = paragraphs.every(({ id }) => paragraphTranslations[id] && !paragraphTranslations[id].error);
  return <section className="page-bilingual" aria-busy={loading}>
    <header className="study-section-head">
      <div>
        <h3>{t('nav.pageLabel', { page: pageNumber })}</h3>
        {!loading && !bilingualError && <p>{t(paragraphs.length === 1 ? 'phase7.paragraphCountOne'
          : 'phase7.paragraphCount', { count: paragraphs.length })}</p>}
      </div>
      {isCurrentPage && bilingualRunning
        ? <button type="button" className="button secondary" onClick={store.stopBilingual}>{t('phase7.stop')}</button>
        : <button type="button" className="button primary" disabled={loading || complete}
          onClick={() => void store.translateAllParagraphs()}>{t('phase7.translatePage')}</button>}
    </header>
    {loading && <p className="translation-pending" role="status">{t('phase7.extracting')}</p>}
    {!loading && bilingualError && <div className="translation-progress">
      <p className="translation-feedback" role="status">{t('phase7.extractFailed')}</p>
      <button className="button secondary" type="button"
        onClick={() => void store.loadPageParagraphs(opened, pageNumber)}>{t('phase7.retry')}</button>
    </div>}
    {!loading && !bilingualError && !paragraphs.length && <p className="translation-feedback">{t('phase7.noParagraphs')}</p>}
    {!loading && <ol className="bilingual-paragraphs">
      {paragraphs.map((paragraph) => {
        const translation = paragraphTranslations[paragraph.id];
        const locate = () => {
          goToPage(pageNumber, paragraph.rect, true);
          if (isNarrowReaderViewport()) setPreferences({ rightInspectorOpen: false });
        };
        return <li key={paragraph.id} onClick={(event) => {
          if (event.target instanceof Element && !event.target.closest('button') && !window.getSelection()?.toString()) locate();
        }}>
          <button className="paragraph-source" type="button" onClick={locate} title={t('phase7.locateParagraph')}>
            <span dir="auto">{paragraph.text}</span><ArrowUpRight aria-hidden="true" />
          </button>
          {translation?.translatedText && <p className="paragraph-translation" dir="auto">{translation.translatedText}</p>}
          {translation?.error && <p className="translation-feedback" role="status">{t(translation.error === 'stopped'
            ? 'phase7.stopped' : translation.error === 'unavailable' ? 'phase7.translationUnavailable' : 'phase7.paragraphFailed')}</p>}
          <div className="paragraph-status">
            {translation?.pending && <span className="translation-pending" role="status">{t('translate.translating')}</span>}
            {translation && !translation.pending && !translation.error
              && <span className="translation-source">{translationSourceLabel(locale, translation.source)}</span>}
            {(!translation || translation.error) && <button type="button" className="button secondary"
              onClick={() => void store.translateParagraph(paragraph)}>{t(translation?.error ? 'phase7.retry' : 'phase7.translateParagraph')}</button>}
          </div>
        </li>;
      })}
    </ol>}
  </section>;
}
