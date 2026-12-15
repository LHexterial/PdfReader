import { Fragment, useEffect, useId, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { MoreHorizontal, Pencil, Plus, Search, X } from 'lucide-react';
import { termId } from '../../core/glossary/glossaryPrompt';
import { useI18n } from '../../i18n';
import { consumeGlossaryRequest, useGlossaryRequest } from '../../store/glossaryView';
import type { OpenDocument } from '../../store/readerState';
import { addTerm, editTerm, removeTerm, setUseEverywhere, useGlossary } from '../../store/useGlossary';
import { useReaderSelector } from '../../store/useReaderStore';
import type { GlossaryTerm } from '../../types';
import { useReducedMotion } from '../../utils/motion';
import { Glossary } from '../icons';
import { EmptyGlossaryIllustration, EmptyState } from '../icons/EmptyIllustrations';
import { IconButton, MenuCheckSlot, Popover } from './controls';
import './glossary.css';

interface TermDraft {
  term: string;
  expansion: string;
  translation: string;
}

const emptyDraft: TermDraft = { term: '', expansion: '', translation: '' };

function letterOf(term: string): string {
  const first = term.trim().charAt(0);
  return /^[a-z]/i.test(first) ? first.toUpperCase() : '#';
}

function groupByLetter(terms: readonly GlossaryTerm[]): [string, GlossaryTerm[]][] {
  const groups = new Map<string, GlossaryTerm[]>();
  for (const item of terms) {
    const key = letterOf(item.term);
    const list = groups.get(key) ?? [];
    list.push(item);
    groups.set(key, list);
  }
  const letters = [...groups.keys()].sort((a, b) => {
    if (a === '#') return 1;
    if (b === '#') return -1;
    return a.localeCompare(b);
  });
  return letters.map((letter) => [
    letter,
    groups.get(letter)!.sort((a, b) => a.term.localeCompare(b.term, undefined, { sensitivity: 'base' })),
  ]);
}

function TermEditor({ initial, focusTarget = 'term', onSubmit, onCancel }: {
  initial: TermDraft;
  focusTarget?: 'term' | 'expansion';
  onSubmit: (draft: TermDraft) => boolean;
  onCancel: () => void;
}) {
  const { t } = useI18n();
  const baseId = useId();
  const [term, setTerm] = useState(initial.term);
  const [expansion, setExpansion] = useState(initial.expansion);
  const [translation, setTranslation] = useState(initial.translation);
  const termInput = useRef<HTMLInputElement>(null);
  const expansionInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const target = focusTarget === 'expansion' ? expansionInput.current : termInput.current;
    target?.focus();
    target?.select?.();
  }, [focusTarget]);

  function onKeyDown(event: KeyboardEvent<HTMLFormElement>) {
    if (event.nativeEvent.isComposing) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      onCancel();
    }
  }

  return <form className="glossary-edit-form" onKeyDown={onKeyDown} onSubmit={(event) => {
    event.preventDefault();
    if (!term.trim()) return;
    onSubmit({ term, expansion, translation });
  }}>
    <div className="glossary-field-group">
      <label className="glossary-field-label" htmlFor={`${baseId}-term`}>{t('glossary.fieldTerm')}</label>
      <input id={`${baseId}-term`} ref={termInput} className="glossary-field term" type="text" maxLength={80}
        value={term} onChange={(event) => setTerm(event.target.value)} />
    </div>
    <div className="glossary-field-group">
      <label className="glossary-field-label" htmlFor={`${baseId}-exp`}>{t('glossary.fieldExpansion')}</label>
      <input id={`${baseId}-exp`} ref={expansionInput} className="glossary-field" type="text" maxLength={160}
        value={expansion} onChange={(event) => setExpansion(event.target.value)} />
    </div>
    <div className="glossary-field-group">
      <label className="glossary-field-label" htmlFor={`${baseId}-trans`}>{t('glossary.fieldTranslation')}</label>
      <input id={`${baseId}-trans`} className="glossary-field" type="text" maxLength={80}
        value={translation} onChange={(event) => setTranslation(event.target.value)} />
    </div>
    <div className="glossary-edit-actions">
      <button type="button" className="button secondary" onClick={onCancel}>{t('app.cancel')}</button>
      <button type="submit" className="button primary" disabled={!term.trim()}>{t('glossary.save')}</button>
    </div>
  </form>;
}

function GlossaryRow({ item, documentId, editing, everywhere, onStartEdit, onSaveEdit, onCancelEdit, goToPage }: {
  item: GlossaryTerm;
  documentId: string;
  editing: boolean;
  everywhere: boolean;
  onStartEdit: () => void;
  onSaveEdit: (draft: TermDraft) => boolean;
  onCancelEdit: () => void;
  goToPage: (page: number, top?: number) => void;
}) {
  const { t } = useI18n();
  const reduced = useReducedMotion();
  const [leaving, setLeaving] = useState(false);
  const rowRef = useRef<HTMLLIElement>(null);

  useEffect(() => {
    if (editing) rowRef.current?.scrollIntoView?.({ block: 'nearest' });
  }, [editing]);

  useEffect(() => {
    const node = rowRef.current;
    if (!leaving || !node) return;
    let done = false;
    const finish = (event?: AnimationEvent) => {
      if (done || (event && event.target !== node)) return;
      done = true;
      setLeaving(false);
      removeTerm(documentId, item.id);
    };
    if (reduced || typeof node.getAnimations !== 'function') {
      finish();
      return;
    }
    const timer = window.setTimeout(() => finish(), 320);
    node.addEventListener('animationend', finish);
    return () => {
      window.clearTimeout(timer);
      node.removeEventListener('animationend', finish);
    };
  }, [leaving, reduced, documentId, item.id]);

  if (editing) {
    return <li ref={rowRef} className="glossary-row" data-editing="true">
      <TermEditor
        initial={{ term: item.term, expansion: item.expansion ?? '', translation: item.translation ?? '' }}
        onSubmit={onSaveEdit}
        onCancel={onCancelEdit}
      />
    </li>;
  }

  return <li ref={rowRef} className="glossary-row" data-state={leaving ? 'leaving' : undefined}
    onDoubleClick={(event) => {
      if (event.target instanceof Element && event.target.closest('button')) return;
      onStartEdit();
    }}>
    <p className="glossary-term" dir="auto">{item.term}</p>
    <div className="glossary-side">
      {item.firstPage !== undefined && <button type="button" className="glossary-pages hit"
        onClick={() => goToPage(item.firstPage!, item.firstTop)}>
        {t('vocab.pageShort', { page: item.firstPage })}
      </button>}
      <div className="glossary-row-actions">
        <IconButton className="hit" label={t('glossary.edit', { term: item.term })} onClick={onStartEdit}>
          <Pencil aria-hidden="true" />
        </IconButton>
        <Popover className="glossary-menu" label={t('glossary.more', { term: item.term })}
          trigger={<MoreHorizontal aria-hidden="true" />}>
          {(dismiss) => <div role="menu" aria-label={t('glossary.more', { term: item.term })}>
            <button type="button" role="menuitemcheckbox" aria-checked={everywhere}
              onClick={() => { dismiss(); setUseEverywhere(item, !everywhere); }}>
              <MenuCheckSlot selected={everywhere} />
              <span>{t(everywhere ? 'glossary.usedEverywhere' : 'glossary.useEverywhere')}</span>
            </button>
            <button type="button" role="menuitem" onClick={() => { dismiss(); setLeaving(true); }}>
              <MenuCheckSlot />
              <span>{t('glossary.remove')}</span>
            </button>
          </div>}
        </Popover>
      </div>
    </div>
    {item.expansion && <p className="glossary-def" dir="auto">{item.expansion}</p>}
    <p className={item.translation ? 'glossary-translation' : 'glossary-translation is-empty'} dir="auto">
      {item.translation || '—'}
    </p>
    {item.source === 'detected' && item.firstPage !== undefined && (
      <span className="glossary-source">{t('glossary.fromPage', { page: item.firstPage })}</span>
    )}
  </li>;
}

export default function GlossaryPanel({ opened, goToPage }: {
  opened: OpenDocument;
  goToPage: (page: number, top?: number) => void;
}) {
  const { t } = useI18n();
  const documentId = opened.docMeta.id;
  const terms = useGlossary(documentId);
  const deskGlossary = useReaderSelector(({ state }) => state.preferences.glossary);
  const deskIds = useMemo(() => new Set((deskGlossary ?? []).map((item) => item.id)), [deskGlossary]);
  const request = useGlossaryRequest();
  const [filter, setFilter] = useState('');
  const [filterIds, setFilterIds] = useState<string[] | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [addKey, setAddKey] = useState(0);
  const [addInitial, setAddInitial] = useState<TermDraft>(emptyDraft);
  const [addFocus, setAddFocus] = useState<'term' | 'expansion'>('term');
  const filterInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setFilter('');
    setFilterIds(null);
    setEditingId(null);
    setAdding(false);
    setAddInitial(emptyDraft);
  }, [documentId]);

  useEffect(() => {
    if (!request || (request.documentId && request.documentId !== documentId)) return;
    if (request.termIds?.length) {
      setFilter('');
      setFilterIds(request.termIds);
      setEditingId(null);
      setAdding(false);
    } else if (request.editTermId) {
      setFilter('');
      setFilterIds(null);
      setAdding(false);
      setEditingId(request.editTermId);
    } else if (request.addDraft !== undefined) {
      setFilter('');
      setFilterIds(null);
      setEditingId(null);
      const draftTerm = request.addDraft.replace(/\s+/g, ' ').trim().slice(0, 80);
      setAddInitial({ term: draftTerm, expansion: '', translation: '' });
      setAddFocus(draftTerm ? 'expansion' : 'term');
      setAddKey((key) => key + 1);
      setAdding(true);
    }
    consumeGlossaryRequest(request.sequence);
  }, [request, documentId]);

  const query = filter.trim().toLocaleLowerCase();
  const visibleTerms = useMemo(() => {
    const idSet = filterIds ? new Set(filterIds) : null;
    return terms.filter((item) => {
      if (idSet && !idSet.has(item.id)) return false;
      if (!query) return true;
      return item.term.toLocaleLowerCase().includes(query)
        || (item.expansion ?? '').toLocaleLowerCase().includes(query)
        || (item.translation ?? '').toLocaleLowerCase().includes(query);
    });
  }, [terms, filterIds, query]);

  const grouped = useMemo(() => groupByLetter(visibleTerms), [visibleTerms]);
  const editedMap = opened.docMeta.glossary?.edits?.changed;
  const hasUneditedDetected = visibleTerms.some((item) =>
    item.source === 'detected' && !Object.keys(editedMap?.[item.id] ?? {}).length);

  function startAdd() {
    setEditingId(null);
    setAddInitial(emptyDraft);
    setAddFocus('term');
    setAddKey((key) => key + 1);
    setAdding(true);
  }

  function submitAdd(draft: TermDraft): boolean {
    const id = addTerm(documentId, draft);
    if (!id) return false;
    setAdding(false);
    setAddInitial(emptyDraft);
    return true;
  }

  function submitEdit(item: GlossaryTerm, draft: TermDraft): boolean {
    const cleanTerm = draft.term.replace(/\s+/g, ' ').trim().slice(0, 80);
    if (!cleanTerm) return false;
    const nextId = termId(cleanTerm);
    const isDuplicate = terms.some((other) => other.id !== item.id && (other.id === nextId || termId(other.term) === nextId));
    editTerm(documentId, item.id, draft);
    if (isDuplicate) return false;
    setEditingId(null);
    return true;
  }

  return <div className="glossary-panel">
    {terms.length > 0 && <div className="glossary-toolbar">
      <div className="search-field">
        <Search aria-hidden="true" />
        <input ref={filterInput} type="search" aria-label={t('glossary.filter')} placeholder={t('glossary.filter')}
          value={filter} onChange={(event) => setFilter(event.target.value)} />
        {filter && <IconButton label={t('nav.clearOutlineFilter')} onClick={() => {
          setFilter('');
          filterInput.current?.focus();
        }}><X /></IconButton>}
      </div>
      <button type="button" className="button secondary glossary-add-btn" onClick={startAdd}>
        <Plus aria-hidden="true" />
        <span>{t('glossary.add')}</span>
      </button>
    </div>}

    {filterIds && <div className="glossary-filter-banner" role="status">
      <span>{t('glossary.used')}</span>
      <IconButton className="hit" label={t('nav.clearOutlineFilter')} onClick={() => setFilterIds(null)}>
        <X aria-hidden="true" />
      </IconButton>
    </div>}

    {adding && <div className="glossary-add-card">
      <TermEditor key={addKey} initial={addInitial} focusTarget={addFocus} onSubmit={submitAdd} onCancel={() => setAdding(false)} />
    </div>}

    {!terms.length && !adding ? (
      <EmptyState illustration={<EmptyGlossaryIllustration />}
        title={t('glossary.emptyTitle')} body={t('glossary.emptyBody')}
        actions={<button type="button" className="button secondary" onClick={startAdd}>
          <Glossary size={16} aria-hidden="true" />
          {t('glossary.add')}
        </button>} />
    ) : !visibleTerms.length && !adding ? (
      <p className="panel-copy glossary-no-match" role="status">{t('glossary.noMatch')}</p>
    ) : (
      <>
        <ul className="glossary-list">
          {grouped.map(([letter, items]) => <Fragment key={letter}>
            <li role="presentation"><h3 className="glossary-letter">{letter}</h3></li>
            {items.map((item) => <GlossaryRow key={item.id} item={item} documentId={documentId}
              editing={editingId === item.id} everywhere={deskIds.has(item.id)}
              onStartEdit={() => { setAdding(false); setEditingId(item.id); }}
              onSaveEdit={(draft) => submitEdit(item, draft)}
              onCancelEdit={() => setEditingId(null)}
              goToPage={goToPage} />)}
          </Fragment>)}
        </ul>
        {hasUneditedDetected && <p className="glossary-detected-note">{t('glossary.detected')}</p>}
      </>
    )}
  </div>;
}
