import { useRef, useState, type JSX } from 'react';
import { createPortal } from 'react-dom';
import { Plus } from 'lucide-react';
import { assign, MAX_COLLECTIONS_PER_DOC } from '../../core/library/collections';
import { useI18n } from '../../i18n';
import { useCollections } from '../../store/useLibrary';
import { useReaderActions, useReaderSelector } from '../../store/useReaderStore';
import { Presence } from '../../utils/presence';
import { CollectionName, CollectionPanel } from './CollectionTabs';
import './CollectionTabs.css';

export function CollectionsPopover(props: { documentIds: string[]; anchor: HTMLElement; onClose(): void }): JSX.Element | null {
  const { documentIds, anchor, onClose } = props;
  const { t, locale } = useI18n();
  const { collections } = useCollections();
  const recents = useReaderSelector(s => s.recents);
  const { patchDocumentMeta } = useReaderActions();
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(true);
  const add = useRef<HTMLButtonElement>(null);
  const selected = new Set(documentIds);
  const targets = recents.filter(doc => selected.has(doc.id));
  const live = new Set(collections.map(c => c.id));
  const numbers = new Intl.NumberFormat(locale);
  const label = documentIds.length === 1
    ? t('library.collections.popover', { name: targets[0]?.name ?? '' })
    : t('library.collections.popoverMany', { count: numbers.format(documentIds.length) });

  function toggle(id: string, on: boolean) {
    const changes = new Map<string, string[]>();
    for (const meta of targets) {
      const result = assign(meta, id, on, live);
      if (!result.ok) return setError(t(result.error));
      changes.set(meta.id, result.collections);
    }
    const collectionsUpdatedAt = Date.now();
    changes.forEach((ids, id) => patchDocumentMeta(id, { collections: ids, collectionsUpdatedAt }));
    setError('');
  }

  return createPortal(<Presence show={open} onExited={onClose}>
    <CollectionPanel anchor={anchor} label={label} dismiss={() => {
      setOpen(false);
      anchor.focus({ preventScroll: true });
    }}>
      <div className="popover-heading">{label}</div>
      <ul className="collections-options scroll-area" aria-label={t('library.collections.label')}>
        {collections.map(c => {
          const members = recents.filter(doc => doc.collections?.includes(c.id));
          const count = members.filter(doc => selected.has(doc.id)).length;
          const checked = count > 0 && count === targets.length;
          const mixed = count > 0 && !checked;
          return <li key={c.id}><label>
            <input type="checkbox" className="hit" checked={checked} aria-label={c.name}
              ref={input => { if (input) input.indeterminate = mixed; }}
              onChange={event => {
                toggle(c.id, !checked);
                // A rejected change may leave the same error and skip a render.
                event.currentTarget.indeterminate = mixed;
              }} />
            <span>{c.name}</span><small>{numbers.format(members.length)}</small>
          </label></li>;
        })}
      </ul>
      {error && <div className="collection-error" role="alert">{error}</div>}
      {adding ? <CollectionName inPopover beforeCreate={() => {
        if (targets.some(doc => new Set(doc.collections?.filter(id => live.has(id))).size >= MAX_COLLECTIONS_PER_DOC)) {
          return t('library.collections.docLimit');
        }
      }} finish={created => {
        if (created) {
          live.add(created.id);
          toggle(created.id, true);
        }
        setAdding(false);
        requestAnimationFrame(() => add.current?.focus());
      }} /> : <button ref={add} type="button" className="text-button collections-new"
        onClick={() => { setError(''); setAdding(true); }}>
        <Plus aria-hidden="true" />{t('library.collections.new')}
      </button>}
    </CollectionPanel>
  </Presence>, anchor.closest('.app-shell') ?? document.body);
}
