import { Fragment, useLayoutEffect, useRef, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { useI18n } from '../../i18n';
import { useAnnotationActions } from '../../store/useAnnotationStore';
import { useOptionalReaderActions } from '../../store/useReaderStore';
import { useTranslationActions, useTranslationState } from '../../store/useTranslationStore';
import type { StudyPromptPreset } from '../../types';
import dinkus from '../ornaments/art/dinkus.svg?raw';
import { Ornament } from '../ornaments/Ornament';
import { StudyResponse, StudyResultActions } from './StudyResult';

const studyPrompts: Record<StudyPromptPreset, string> = {
  grammar: 'Break down the sentence grammar: identify the main clause, subordinate clauses, and how modifiers attach. Use the context sentence if the selected text is only a fragment.',
  explain: 'Explain the meaning of the selected text in its PDF context, including relevant technical terms, figures of speech, or background when supported by the excerpt.',
  expressions: 'Identify idiomatic alternatives, academic collocations, and reusable sentence patterns for the selected text. Give concise examples.',
};

export function StudyThread({ documentId, pageNumber }: { documentId?: string; pageNumber?: number }) {
  const { t } = useI18n();
  const store = useTranslationActions();
  const { studyTurns, studyPending, query, activeSelection } = useTranslationState();
  const firstQuestion = studyTurns.findIndex((turn) => turn.role === 'user');
  const annotations = useAnnotationActions();
  const reader = useOptionalReaderActions();
  const [input, setInput] = useState('');
  const thread = useRef<HTMLElement>(null);
  const scrollContainer = useRef<HTMLElement>(null);
  const followOutput = useRef(false);

  useLayoutEffect(() => {
    const container = thread.current?.closest<HTMLElement>('.inspector-body, .sidebar-content');
    if (!container) return;
    scrollContainer.current = container;
    const trackScroll = () => {
      followOutput.current = container.scrollHeight - container.scrollTop - container.clientHeight <= 96;
    };
    trackScroll();
    container.addEventListener('scroll', trackScroll, { passive: true });
    return () => {
      container.removeEventListener('scroll', trackScroll);
      scrollContainer.current = null;
    };
  }, []);

  useLayoutEffect(() => {
    const container = scrollContainer.current;
    if (container && studyTurns.length && followOutput.current) container.scrollTop = container.scrollHeight;
  }, [studyTurns]);

  return <section className="study-thread" ref={thread} aria-labelledby="study-thread-title">
    <header className="study-section-head">
      <h3 id="study-thread-title">{t('phase7.studyHeading')}</h3>
      {studyTurns.length > 0 && <button className="button secondary" type="button" onClick={store.clearStudyThread}>
        {t('phase7.clearStudy')}
      </button>}
    </header>
    <div className="study-chips" role="group" aria-label={t('phase7.studyPresets')}>
      {(Object.keys(studyPrompts) as StudyPromptPreset[]).map((preset) =>
        <button className="study-chip" type="button" key={preset} disabled={studyPending}
          onClick={() => void store.askFollowUp(studyPrompts[preset], preset)}>
          {t(`phase7.${preset}`)}
        </button>)}
    </div>
    {studyTurns.length > 0 && <ol className="study-turns">
      {studyTurns.map((turn, index) => <Fragment key={turn.id}>
        {turn.role === 'user' && index !== firstQuestion && <li className="study-dinkus" aria-hidden="true">
          <Ornament svg={dinkus} name="dinkus" still />
        </li>}
        <li data-role={turn.role}>
          <span className="study-turn-role">{t(turn.role === 'user' ? 'phase7.question' : 'phase7.answer')}</span>
          {turn.content && <StudyResponse content={turn.preset ? t(`phase7.${turn.preset}`) : turn.content} />}
          {turn.pending && <p className="translation-pending" role="status">{t('phase7.generating')}</p>}
          {turn.error && <div className="translation-progress">
            <p className="translation-feedback" role="status">{t(turn.error === 'stopped'
              ? 'phase7.stopped' : turn.error === 'configuration' ? 'phase7.configureAi' : 'phase7.studyFailed')}</p>
            {turn.error === 'configuration'
              ? <button className="button secondary" type="button" onClick={store.openSettings}>{t('topbar.translationSettings')}</button>
              : <button className="button secondary" type="button" disabled={studyPending}
                onClick={() => void store.retryFollowUp(turn.id)}>{t('phase7.retry')}</button>}
          </div>}
          {turn.role === 'assistant' && !turn.pending && turn.content && <StudyResultActions content={turn.content}
            saveLabel="phase7.savePageNote" save={documentId && (pageNumber || reader) ? async () => {
              const targetPage = pageNumber ?? reader?.getReaderState().currentPage;
              if (!targetPage) return false;
              const selectedRect = activeSelection?.pageNumber === targetPage ? activeSelection.normalizedRects[0] : undefined;
              const { x, y } = selectedRect ?? { x: .12, y: .12 };
              return Boolean(await annotations.create({
                documentId, pageNumber: targetPage, kind: 'note', color: annotations.getSnapshot().activeColor,
                rects: [{ x, y, width: 0, height: 0 }], quote: query, comment: turn.content,
              }));
            } : undefined} />}
        </li>
      </Fragment>)}
    </ol>}
    <form className="translate-search follow-up-input" onSubmit={(event) => {
      event.preventDefault();
      if (!input.trim() || studyPending) return;
      void store.askFollowUp(input);
      setInput('');
    }}>
      <textarea rows={2} aria-label={t('phase7.followUp')} placeholder={t('phase7.followUpPlaceholder')}
        value={input} onChange={(event) => setInput(event.target.value)} onKeyDown={(event) => {
          if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
            event.preventDefault();
            event.currentTarget.form?.requestSubmit();
          }
        }} />
      <button type="submit" className="icon-button" aria-label={t('phase7.sendFollowUp')}
        data-tip={t('phase7.sendFollowUp')} disabled={studyPending || !input.trim()}><ArrowRight /></button>
    </form>
    {studyPending && <button className="button secondary" type="button" onClick={store.stop}>{t('phase7.stop')}</button>}
  </section>;
}
