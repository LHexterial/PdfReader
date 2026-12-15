import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { customDictionary } from '../../core/translation/customDict';
import { useI18n } from '../../i18n';
import type { OpenDocument } from '../../store/readerState';
import { markKnown } from '../../store/useKnownWords';
import { useReaderSelector } from '../../store/useReaderStore';
import { useVocabActions, useVocabStore } from '../../store/useVocabStore';
import type { VocabEntry } from '../../types';
import { useReducedMotion } from '../../utils/motion';
import { useModalDialog } from '../../utils/presence';
import { IconButton, onDialogBackdropClick } from '../layout/controls';
import { Ornament } from '../ornaments/Ornament';
import intro from '../ornaments/art/spot-words-first.svg?raw';
import end from '../ornaments/art/words-first.svg?raw';

type Card = Pick<VocabEntry, 'word' | 'summaryZh' | 'contextSentence' | 'pageNumber' | 'rects'> & { short: boolean };

async function meaning(word: string): Promise<Card | undefined> {
  const custom = await customDictionary.lookup([word]).catch(() => undefined);
  if (custom?.zh) return { word, summaryZh: custom.zh, short: false };
  const core = await import('../../core/translation/coreLexicon').then(m => m.coreLexicon.get(word)).catch(() => undefined);
  if (core?.zh) return { word, summaryZh: core.zh, short: false };
  const pack = await import('../../core/vocab/wordTiers').then(m => m.loadTierMeanings()).catch(() => undefined);
  const summaryZh = pack?.get(word);
  if (summaryZh) return { word, summaryZh, short: true };
}

async function prepare(lemmas: string[], opened?: OpenDocument) {
  const results = await Promise.all([...new Set(lemmas)].slice(0, 20).map(meaning));
  const cards = results.filter((card): card is Card => !!card);
  if (!opened || !cards.length) return cards;
  const text = await import('../../core/pdf/pageText').catch(() => undefined);
  if (!text) return cards;
  // One pass in reading order over the available models. Never start extraction from the deck.
  const missing = new Map(cards.map(card => [card.word, card]));
  for (let page = 1; page <= opened.pdfDoc.numPages && missing.size; page++) {
    const model = text.peekPageText(opened.pdfDoc, opened.instance, page);
    for (const paragraph of model?.paragraphs ?? []) {
      for (const token of paragraph.tokens) {
        const span = paragraph.sentences[token.sentence];
        if (!span) continue;
        for (const lemma of token.lemmas) {
          const card = missing.get(lemma);
          if (!card) continue;
          card.contextSentence = paragraph.text.slice(span.start, span.end);
          card.pageNumber = page;
          card.rects = [paragraph.rect];
          missing.delete(lemma);
        }
      }
    }
  }
  return cards;
}

let finishedOnce = false;
function EndArt() {
  const reduced = useReducedMotion();
  const [still] = useState(finishedOnce);
  useEffect(() => { finishedOnce = true; }, []);
  return <Ornament svg={end} name="words-first" still={still || reduced} />;
}

export function PreviewDeck({ lemmas, documentId, onClose }: {
  lemmas: string[]; documentId: string; onClose(): void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useModalDialog(dialog);
  const { t } = useI18n();
  const vocab = useVocabActions();
  const { entries } = useVocabStore();
  const opened = useReaderSelector(({ state }) => state.opened?.docMeta.id === documentId
    ? state.opened : state.tabs.find(tab => tab.documentId === documentId)?.runtime ?? undefined);
  const name = useReaderSelector(({ recents }) => recents.find(doc => doc.id === documentId)?.name);
  const documentName = opened?.docMeta.name ?? name ?? '';
  const [cards, setCards] = useState<Card[]>();
  const [index, setIndex] = useState(-1);
  const [saved, setSaved] = useState<string[]>([]);
  const [known, setKnown] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  useEffect(() => {
    let live = true;
    void prepare(lemmas, opened).then(items => { if (live) setCards(items); });
    return () => { live = false; };
  }, [lemmas, opened]);

  const total = cards?.length ?? 0;
  const card = cards?.[index];
  const done = index >= total;
  const isSaved = card && (saved.includes(card.word) || entries.some(entry => entry.normalized === card.word));
  const isKnown = card && known.includes(card.word);
  useLayoutEffect(() => {
    dialog.current?.querySelector<HTMLElement>('[data-step-focus]')?.focus({ preventScroll: true });
  }, [cards, index]);

  async function act(action: 'save' | 'known') {
    if (!card || busy || (action === 'save' ? isSaved : isKnown)) return;
    setBusy(true);
    setError(false);
    const { word, summaryZh, contextSentence, pageNumber, rects } = card;
    try {
      if (action === 'save') {
        if (await vocab.save({ word, lemma: word, summaryZh, contextSentence, pageNumber, rects, documentId, documentName }))
          setSaved(items => [...items, word]);
        else setError(true);
      } else {
        await markKnown(word, 'reader');
        setKnown(items => [...items, word]);
      }
    } catch { setError(true); }
    finally {
      setBusy(false);
      dialog.current?.querySelector<HTMLElement>('[data-step-focus]')?.focus({ preventScroll: true });
    }
  }

  function advance() {
    if (!cards || busy) return;
    if (!total || done) onClose();
    else {
      setError(false);
      setIndex(index + 1);
    }
  }

  return <dialog ref={dialog} className="review-dialog scroll-area preview-dialog" aria-labelledby="review-title"
    onClick={event => onDialogBackdropClick(event, onClose)}
    onCancel={event => { event.preventDefault(); onClose(); }}
    onKeyDown={event => {
      if (event.nativeEvent.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.repeat) return;
      const key = event.key.toLowerCase();
      if (key === ' ' && event.target instanceof HTMLButtonElement) return;
      if (key === ' ' || key === 'arrowright') advance();
      else if (key === 's' || key === 'k') void act(key === 's' ? 'save' : 'known');
      else return;
      event.preventDefault();
    }}>
    <div className="review-progress" aria-hidden="true">
      <span style={{ transform: `scaleX(${total ? Math.max(index, 0) / total : 0})` }} />
    </div>
    <header className="review-head">
      <h2 id="review-title">{t('preview.title')}</h2>
      <span className="review-count" aria-live="polite">{card && t('review.position', { position: index + 1, total })}</span>
      <IconButton className="review-close" label={t('prefs.close')} onClick={onClose}><X /></IconButton>
    </header>
    {card ? <>
      <section className="review-card preview-card" key={index} data-state="entering">
        <h3 className="review-word" lang="en" tabIndex={-1} data-step-focus>{card.word}</h3>
        <p className="review-meaning" dir="auto">{card.summaryZh}</p>
        {card.short && <p className="review-note">{t('gloss.shortMeaningSource')}</p>}
        {card.contextSentence && <blockquote className="review-sentence">{card.contextSentence}</blockquote>}
        {error && <p role="alert">{t('vocab.saveError')}</p>}
      </section>
      <footer className="preview-actions">
        <button className="button" disabled={busy || isSaved} aria-keyshortcuts="S" onClick={() => void act('save')}>
          {t(isSaved ? 'preview.saved' : 'annot.saveWord')}
        </button>
        <button className="button" disabled={busy || isKnown} aria-pressed={isKnown} aria-keyshortcuts="K"
          onClick={() => void act('known')}>{t('gloss.knowThis')}</button>
        <button className="button primary" disabled={busy} aria-keyshortcuts="Space ArrowRight"
          onClick={advance}>{t('preview.next')}</button>
        <p className="review-note">{t('preview.keys')}</p>
      </footer>
    </> : <section className="review-done" aria-live="polite" aria-busy={!cards}>
      {!cards ? null : !total ? <h3>{t('preview.empty')}</h3> : done ? <>
        <EndArt />
        <h3>{t('preview.doneTitle')}</h3>
        <p>{t('preview.doneBody', { saved: saved.length, known: known.length })}</p>
      </> : <>
        <Ornament svg={intro} name="spot-words-first" still />
        <p>{t(total === 1 ? 'preview.introOne' : 'preview.intro', { count: total, document: documentName })}</p>
      </>}
      {cards && <button className="button primary" data-step-focus onClick={advance} aria-keyshortcuts="Space ArrowRight">
        {t(!total || done ? 'preview.backToDocument' : 'preview.start')}
      </button>}
    </section>}
  </dialog>;
}
