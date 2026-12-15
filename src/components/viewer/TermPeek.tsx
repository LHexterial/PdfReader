import { useEffect, useLayoutEffect, useRef } from 'react';
import { ArrowUpRight, Pencil, Pin, X } from 'lucide-react';
import type { DestinationTarget } from '../../core/pdf/outline';
import { useI18n } from '../../i18n';
import { openGlossary } from '../../store/glossaryView';
import { useOnceHint } from '../../store/onceHints';
import { useGlossary } from '../../store/useGlossary';
import { getPeekState } from '../../store/usePeekStore';

export default function TermPeek({
  termId, documentId, labelId, hoverId, pinned = false, onJump, onPin, onClose,
}: {
  termId: string;
  documentId: string;
  labelId: string;
  hoverId?: string;
  pinned?: boolean;
  onJump: (target: DestinationTarget) => void;
  onPin?: () => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const terms = useGlossary(documentId);
  const term = terms.find((item) => item.id === termId);
  const hint = useOnceHint('term-peek');
  const shownHint = useRef(hint.show);
  useEffect(() => () => {
    if (shownHint.current) hint.spend();
    // Spend the first-use hint once the first term peek closes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const jump = () => {
    if (term?.firstPage === undefined) return;
    onJump({ pageNumber: term.firstPage, top: term.firstTop });
  };
  const edit = () => {
    if (!term) return;
    hint.spend();
    onClose();
    openGlossary({ documentId, editTermId: term.id });
  };

  useLayoutEffect(() => {
    if (pinned || !hoverId || !term) return;
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
      if (getPeekState().hover?.id !== hoverId) return;
      const target = event.target instanceof Element ? event.target : null;
      if (target?.closest('input, textarea, select, [contenteditable]')) return;
      const key = event.key.toLowerCase();
      if (key === 'p' && onPin) {
        event.preventDefault();
        event.stopPropagation();
        onPin();
      } else if (key === 'e') {
        event.preventDefault();
        event.stopPropagation();
        edit();
      } else if (event.key === 'Enter' && !event.shiftKey && !(event.target instanceof HTMLButtonElement) && term.firstPage !== undefined) {
        event.preventDefault();
        event.stopPropagation();
        jump();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  });

  if (!term) return null;

  return <div className="term-peek-body" onKeyDown={pinned ? (event) => {
    const key = event.key.toLowerCase();
    if (key === 'e') {
      event.preventDefault();
      edit();
    } else if (event.key === 'Enter' && !(event.target instanceof HTMLButtonElement) && term.firstPage !== undefined) {
      event.preventDefault();
      jump();
    }
  } : undefined}>
    <span id={labelId} className="visually-hidden">{t('glossary.peekAria', { term: term.term })}</span>
    <header className="term-peek-head">
      <strong className="term-peek-term" dir="auto">{term.term}</strong>
      <div className="term-peek-actions">
        <button type="button" className="peek-icon hit" aria-label={t('glossary.edit', { term: term.term })}
          aria-keyshortcuts="E" onClick={edit}><Pencil aria-hidden="true" /></button>
        {!pinned && onPin && <button type="button" className="peek-icon hit" aria-label={t('peek.pin')}
          aria-keyshortcuts="P" onClick={onPin}><Pin aria-hidden="true" /></button>}
        {pinned && <button type="button" className="peek-icon hit" aria-label={t('peek.close')}
          onClick={onClose}><X aria-hidden="true" /></button>}
      </div>
    </header>
    {term.expansion && <p className="term-peek-expansion" dir="auto">{term.expansion}</p>}
    {term.translation && <p className="term-peek-translation" dir="auto">{term.translation}</p>}
    {term.firstPage !== undefined && <button type="button" className="term-peek-folio hit" onClick={jump}>
      <span>{t('glossary.firstDefined', { page: term.firstPage })}</span>
      <ArrowUpRight aria-hidden="true" />
    </button>}
    {shownHint.current && <p className="term-peek-hint" role="note">{t('glossary.hintPeek')}</p>}
    {!pinned && <p className="term-peek-keys">{t('glossary.peekKeys')}</p>}
  </div>;
}
