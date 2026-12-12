import { useEffect, useMemo, useRef } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { translationSourceLabel, useI18n } from '../../i18n';
import { isNarrowReaderViewport } from '../../platform/runtime';
import { useAnnotationStore } from '../../store/useAnnotationStore';
import type { OpenDocument } from '../../store/readerState';
import { useReaderActions, useReaderSelector } from '../../store/useReaderStore';
import { useTranslationActions, useTranslationState } from '../../store/useTranslationStore';
import type { AnnotationRecord, PageParagraph } from '../../types';
import pilcrow from '../ornaments/art/pilcrow.svg?raw';
import { Ornament } from '../ornaments/Ornament';

// extractPageLayout uses rotation 0. AnnotationRecord.rects are already in the same
// top-left fractions of the unrotated page, independent of the current viewer rotation.
export function paragraphHasAnnotation(
  { pageNumber, rect }: Pick<PageParagraph, 'pageNumber' | 'rect'>,
  annotations: readonly Pick<AnnotationRecord, 'pageNumber' | 'kind' | 'rects'>[],
) {
  const right = rect.x + rect.width;
  const bottom = rect.y + rect.height;
  return annotations.some((note) => note.pageNumber === pageNumber && (note.kind === 'highlight' || note.kind === 'note')
    && note.rects.some(({ x, y, width, height }) => {
      // Sticky notes use a point anchor, with no area to measure.
      if (note.kind === 'note' && !width && !height) return x > rect.x && x < right && y > rect.y && y < bottom;
      if (width <= 0 || height <= 0) return false;
      const overlapX = Math.min(right, x + width) - Math.max(rect.x, x);
      const overlapY = Math.min(bottom, y + height) - Math.max(rect.y, y);
      return overlapX > 0 && overlapY > 0 && overlapX * overlapY >= .3 * width * height;
    }));
}

export function PageBilingualPanel({ opened, pageNumber: requestedPage }: { opened: OpenDocument; pageNumber?: number }) {
  const { t, locale } = useI18n();
  const { goToPage, setPreferences } = useReaderActions();
  const pageNumber = useReaderSelector(({ state }) => requestedPage ?? state.currentPage);
  const { annotations } = useAnnotationStore();
  const pageNotes = useMemo(() => annotations.filter((note) =>
    note.documentId === opened.docMeta.id && note.pageNumber === pageNumber), [annotations, opened.docMeta.id, pageNumber]);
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
        <p>{!loading && !bilingualError && t(paragraphs.length === 1 ? 'phase7.paragraphCountOne'
          : 'phase7.paragraphCount', { count: paragraphs.length })}</p>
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
            <span dir="auto">
              <span className="paragraph-flag">{paragraphHasAnnotation(paragraph, pageNotes) && <>
                <Ornament svg={pilcrow} name="pilcrow" still />
                <span className="visually-hidden">{t('phase7.paragraphHasNote')}</span>
              </>}</span>
              {paragraph.text}
            </span>
            <ArrowUpRight aria-hidden="true" />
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
