import { useLayoutEffect, useRef, useState } from 'react';
import type { Ref } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { useI18n } from '../../i18n';
import type { VocabContext, VocabEntry } from '../../types';
import { useReducedMotion } from '../../utils/motion';
import ribbon from '../ornaments/art/context-primary.svg?raw';
import { surface } from './clozeFace';

// Count wrapped fragments of the prose only. The inline gap sizes itself entirely in CSS.
function fitProse(node: HTMLSpanElement, text: string, before: boolean) {
  node.textContent = text;
  if (node.getClientRects().length <= 2) return;
  const words = text.match(/\S+\s*/g) ?? [];
  const crop = (count: number) => before
    ? '… ' + words.slice(words.length - count).join('')
    : (text.startsWith(' ') ? ' ' : '') + words.slice(0, count).join('').trimEnd() + '…';
  let low = 0, high = words.length;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    node.textContent = crop(mid);
    if (node.getClientRects().length <= 2) low = mid;
    else high = mid - 1;
  }
  node.textContent = crop(low);
}

function Sentence({ context, active, revealed, typing, input, check }: {
  context: VocabContext; active: boolean; revealed: boolean; typing: boolean; input?: Ref<HTMLInputElement>; check(): void;
}) {
  const { t } = useI18n();
  const reduced = useReducedMotion();
  const previous = useRef(active);
  const [motion, setMotion] = useState<'entering' | 'leaving'>();
  useLayoutEffect(() => {
    if (reduced || revealed) setMotion(undefined);
    else if (active !== previous.current) setMotion(active ? 'entering' : 'leaving');
    previous.current = active;
  }, [active, reduced, revealed]);
  const { sentence, wordStart, wordLength } = context;
  const before = useRef<HTMLSpanElement>(null);
  const after = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const left = before.current!, right = after.current!;
    const fit = () => {
      fitProse(left, sentence.slice(0, wordStart), true);
      fitProse(right, sentence.slice(wordStart + wordLength), false);
    };
    fit();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(fit);
    observer.observe(left.parentElement!);
    return () => observer.disconnect();
  }, [sentence, wordStart, wordLength]);
  const word = surface(context);
  const hint = { letter: word[0], count: wordLength };
  return <p className="cloze-sentence" data-state={motion} aria-hidden={!active || undefined}
    onAnimationEnd={event => { if (event.target === event.currentTarget) setMotion(undefined); }}>
    <span ref={before} />
    <span className="cloze-gap" data-revealed={revealed || undefined}
      role={!revealed && !typing ? 'img' : undefined}
      aria-label={!revealed && !typing ? t('review.clozeBlank', hint) : undefined}>
      <span className="cloze-fill">{word}</span>
      {typing && active && !revealed && <label className="cloze-target"><input ref={input} className="cloze-field" aria-label={t('review.typeAnswerLabel', hint)}
        autoComplete="off" autoCapitalize="off" spellCheck={false}
        onKeyDown={event => {
          if (event.key === 'Enter' && !event.nativeEvent.isComposing && !event.repeat) {
            event.preventDefault();
            check();
          }
        }} /></label>}
    </span>
    <span ref={after} />
  </p>;
}

export function ClozeCard({ entry, contexts, context, revealed, typing, input, hint, answer, titleId, check, next, jump }: {
  entry: VocabEntry; contexts: VocabContext[]; context: VocabContext; revealed: boolean; typing: boolean;
  hint: boolean; answer?: Ref<HTMLDivElement>; input?: Ref<HTMLInputElement>; titleId?: string; check(): void; next(): void; jump?: () => void;
}) {
  const { t } = useI18n();
  const { documentName, pageNumber, primary } = context;
  const folio = <>
    {primary && <span className="context-primary" aria-hidden="true" dangerouslySetInnerHTML={{ __html: ribbon }} />}
    <span>{[documentName, t('vocab.pageShort', { page: pageNumber })].filter(Boolean).join(' · ')}</span>
  </>;
  return <>
    <p className="review-prompt" id={titleId}>{t('review.clozePrompt')}</p>
    <p className="cloze-hint">{t('review.clozeHint', { letter: surface(context)[0], count: context.wordLength })}</p>
    {hint && <p className="review-note">{t('review.hintCloze')}</p>}
    <div className="cloze-contexts">
      {contexts.map(item => <Sentence key={item.id} context={item} active={item.id === context.id}
        revealed={revealed && item.id === context.id} typing={typing} input={input} check={check} />)}
    </div>
    <div className="context-chips">
      {jump ? <button className="context-chip review-source" onClick={jump} aria-keyshortcuts="J"
        aria-label={t('review.jumpToContext')} data-tip={t('review.jumpToContext')}
        aria-description={primary ? t('vocab.contextChipMain', { document: documentName, page: pageNumber }) : undefined}>
        {folio}<ArrowUpRight size={16} />
      </button> : <span className="context-chip review-source">{folio}</span>}
      {contexts.length > 1 && !revealed && <button className="button" onClick={next} aria-keyshortcuts="C">
        {t('review.nextContext')}
      </button>}
    </div>
    <div className="review-answer-space" data-revealed={revealed || undefined}>
      <div className="review-answer" role="region" aria-label={t('review.answer')} ref={answer} tabIndex={-1}
        aria-hidden={!revealed || undefined} inert={!revealed || undefined}>
        <div className={revealed ? 'cloze-meaning' : 'cloze-reserve'}>
          <p className="review-meaning" dir="auto">{entry.summaryZh}</p>
          {entry.contextualNote && <p className="review-note" dir="auto">{entry.contextualNote}</p>}
        </div>
      </div>
    </div>
  </>;
}
