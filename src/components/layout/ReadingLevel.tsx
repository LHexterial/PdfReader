import { Fragment, useEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { resolveVocabulary } from '../../core/vocab/vocabularyPreferences';
import { useI18n } from '../../i18n';
import type { MessageKey } from '../../i18n';
import type { OpenDocument } from '../../store/readerState';
import { shallowEqual, useReaderActions, useReaderSelector } from '../../store/useReaderStore';
import type { ReadingLevel as ReadingLevelData } from '../../types';
import { useReducedMotion } from '../../utils/motion';
import { ReadingLevel as ReadingLevelIcon } from '../icons';
import { useReadingLevelComputing } from '../learning/VocabularyRuntime';
import { openReviewDeck } from '../vocab/reviewDeckState';
import './ReadingLevel.css';

const animatedDocs = new Set<string>();
const SELECT_WAIT_MS = 1000;
const MIN_RECOGNISED = 300;
const SAMPLE_PAGE_COUNT = 60;

export function resetReadingLevelAnimationForTests() {
  animatedDocs.clear();
}

export function bandMessageKey(band: ReadingLevelData['band']): MessageKey {
  return band === 'easy' ? 'level.easy' : band === 'comfortable' ? 'level.comfortable' : 'level.demanding';
}

export function markerOffsetPx(coveragePercent: number): number {
  const clamped = Math.min(100, Math.max(85, coveragePercent));
  return ((clamped - 85) / 15) * 120;
}

function selectWordInPage(pageNumber: number, surface: string, windowId?: string | null): boolean {
  const pane = windowId && document.querySelector(`:is(.window-pane, .reader-scroll)[data-window-id="${windowId}"]`);
  const layer = (pane || document).querySelector<HTMLElement>(`.pdf-page[data-page-number="${pageNumber}"] .textLayer`);
  if (!layer) return false;
  const target = surface.toLowerCase();
  const walker = document.createTreeWalker(layer, NodeFilter.SHOW_TEXT);
  let node: Node | null;
  while ((node = walker.nextNode())) {
    const text = node.textContent ?? '';
    const idx = text.toLowerCase().indexOf(target);
    if (idx < 0) continue;
    const before = idx > 0 ? text[idx - 1] : '';
    const after = text[idx + surface.length] ?? '';
    if (/[a-z]/i.test(before) || /[a-z]/i.test(after)) continue;
    const range = document.createRange();
    range.setStart(node, idx);
    range.setEnd(node, idx + surface.length);
    const selection = window.getSelection();
    if (!selection) return false;
    selection.removeAllRanges();
    selection.addRange(range);
    document.dispatchEvent(new Event('selectionchange'));
    layer.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
    return true;
  }
  return false;
}

export function ReadingLevelRow({ opened, open }: { opened: OpenDocument; open: boolean }) {
  const { t } = useI18n();
  const { goToPage } = useReaderActions();
  const reducedMotion = useReducedMotion();
  const { rawVocabulary, windowId } = useReaderSelector(({ state }) => ({
    rawVocabulary: state.preferences.vocabulary, windowId: state.activeWindowId,
  }), shallowEqual);
  const vocab = resolveVocabulary(rawVocabulary);
  const docId = opened.docMeta.id;
  const level = opened.docMeta.level;
  const computing = useReadingLevelComputing(docId);
  const [animateMarker, setAnimateMarker] = useState(false);
  const jumpAbort = useRef<AbortController | null>(null);

  const hasEstimate = Boolean(level && level.recognised >= MIN_RECOGNISED);
  useEffect(() => {
    if (!open || !hasEstimate || reducedMotion || animatedDocs.has(docId)) {
      setAnimateMarker(false);
      return;
    }
    animatedDocs.add(docId);
    setAnimateMarker(true);
  }, [open, hasEstimate, reducedMotion, docId]);

  useEffect(() => () => { jumpAbort.current?.abort(); }, [docId, windowId]);

  if (!vocab.showReadingLevel) return null;

  const pct = level ? Math.round(level.coverage * 100) : 0;
  const percentText = `${pct}%`;
  const bandLabel = level ? t(bandMessageKey(level.band)) : '';
  const tooFew = Boolean(level && level.recognised < MIN_RECOGNISED);
  const showComputing = !level || (computing && !hasEstimate);

  async function jumpToWord(lemma: string) {
    jumpAbort.current?.abort();
    const controller = new AbortController();
    jumpAbort.current = controller;
    try {
      const { loadPageText, peekPageText } = await import('../../core/pdf/pageText');
      if (controller.signal.aborted) return;
      const total = opened.docMeta.numPages;
      let hit: { page: number; rect: { x: number; y: number; width: number; height: number }; surface: string } | undefined;
      for (let page = 1; page <= total; page++) {
        if (controller.signal.aborted) return;
        const model = peekPageText(opened.pdfDoc, opened.instance, page)
          ?? await loadPageText(opened.pdfDoc, opened.instance, page, controller.signal);
        for (const paragraph of model.paragraphs) {
          const token = paragraph.tokens.find((tok) => tok.normalized === lemma || tok.lemmas.includes(lemma));
          if (token) {
            hit = { page, rect: paragraph.rect, surface: token.surface };
            break;
          }
        }
        if (hit) break;
      }
      if (!hit || controller.signal.aborted) return;
      goToPage(hit.page, hit.rect, true);
      if (selectWordInPage(hit.page, hit.surface, windowId)) return;
      const deadline = Date.now() + SELECT_WAIT_MS;
      const poll = () => {
        if (controller.signal.aborted || Date.now() > deadline) return;
        if (selectWordInPage(hit!.page, hit!.surface, windowId)) return;
        window.setTimeout(poll, 80);
      };
      window.setTimeout(poll, 80);
    } catch {
      // Aborted or unavailable; leave viewer untouched.
    }
  }

  return <section className="level-section" aria-label={t('level.title')}>
    <div className="level-row">
      <div className="level-head">
        <ReadingLevelIcon size={16} aria-hidden="true" />
        <span>{t('level.title')}</span>
      </div>
      {showComputing ? <>
        <p className="level-meta" role="status">{t('level.computing')}</p>
        <div className="level-rule-box">
          <div className="level-rule" data-empty="" role="meter" aria-valuemin={85} aria-valuemax={100}
            aria-valuenow={85} aria-valuetext={t('level.computing')} />
        </div>
      </> : tooFew ? <>
        <p className="level-meta">{t('level.tooFew')}</p>
        <div className="level-rule-box">
          <div className="level-rule" data-empty="" role="meter" aria-valuemin={85} aria-valuemax={100}
            aria-valuenow={85} aria-valuetext={t('level.tooFew')} />
        </div>
      </> : <>
        <div className="level-band">
          <strong>{bandLabel}</strong>
          <small>{t('level.coverage', { percent: percentText })}</small>
        </div>
        <div className="level-rule-box">
          <div className="level-rule" role="meter" aria-valuemin={85} aria-valuemax={100}
            aria-valuenow={Math.min(100, Math.max(85, pct))}
            aria-valuetext={t('level.aria', { band: bandLabel, percent: percentText })}>
            <span className="level-tick" style={{ '--at': vocab.comfortableFrom } as CSSProperties} aria-hidden="true" />
            <span className="level-tick" style={{ '--at': vocab.easyFrom } as CSSProperties} aria-hidden="true" />
            <span className="level-marker"
              style={{ '--level-x': `${markerOffsetPx(pct)}px` } as CSSProperties}
              data-animate={animateMarker ? '' : undefined}
              onAnimationEnd={() => setAnimateMarker(false)}
              aria-hidden="true" />
          </div>
        </div>
        {level?.sampled && <p className="level-meta">{t('level.sampled', { count: SAMPLE_PAGE_COUNT })}</p>}
      </>}
    </div>

    {hasEstimate && level && level.hardWords.length > 0 && <div className="level-words">
      <div className="level-words-head">
        <span className="level-words-title">
          {t('level.wordsFirst')} ({level.hardWords.length})
        </span>
        <button type="button" className="level-preview-btn"
          onClick={() => openReviewDeck({ mode: 'preview', documentId: docId, lemmas: level.hardWords })}>
          {t('level.preview')}
        </button>
      </div>
      <p className="level-words-list">
        {level.hardWords.slice(0, 20).map((word, index) => <Fragment key={word}>
          {index > 0 && <span className="level-word-sep" aria-hidden="true"> · </span>}
          <button type="button" className="level-word-btn"
            aria-label={t('level.wordAria', { word })}
            onClick={() => void jumpToWord(word)}>
            {word}
          </button>
        </Fragment>)}
      </p>
    </div>}
  </section>;
}
