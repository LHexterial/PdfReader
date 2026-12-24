import { useEffect, useRef, useState } from 'react';
import { citationKey, detectCitation, loadFirstPages, toBibTeX, toRis } from '../../core/pdf/citationMeta';
import { detectedCitations as cache } from '../../core/pdf/detectedCitations';
import { readerStorage } from '../../core/storage/db';
import { useI18n } from '../../i18n';
import { useReaderActions } from '../../store/useReaderStore';
import { isCitationRecord, type CitationField, type CitationType, type DetectedCitation } from '../../types/citation';
import { copyToClipboard } from '../../utils/clipboard';
import { Presence, useModalDialog } from '../../utils/presence';
import { CopyStateIcon, useCopyConfirmation } from './controls';
import { TextSwitcher } from './switchers';
import './cite.css';

const types: CitationType[] = ['article', 'inproceedings', 'misc', 'thesis', 'book'];
const fields: CitationField[] = ['type', 'title', 'authors', 'year', 'venue', 'volume', 'pages', 'doi', 'arxiv', 'url', 'key'];
const empty: DetectedCitation = { record: { type: 'misc', title: '', authors: [], key: '' }, found: [] };
type Props = { documentId: string; onClose(): void };

export default function CiteDialog({ documentId, onClose }: Props) {
  const [show, setShow] = useState(true);
  return <Presence show={show} onExited={onClose}>
    <Editor documentId={documentId} onClose={() => setShow(false)} />
  </Presence>;
}

function Editor({ documentId, onClose }: Props) {
  const { t } = useI18n();
  const dialog = useRef<HTMLDialogElement>(null);
  useModalDialog(dialog);
  const { getSnapshot, patchDocumentMeta } = useReaderActions();
  const [source] = useState(() => {
    const { state, recents, cachedRecentIds } = getSnapshot();
    const tab = state.tabs.find(item => item.documentId === documentId);
    const meta = tab?.docMeta ?? recents.find(item => item.id === documentId);
    return { pdf: tab?.runtime?.pdfDoc, name: meta?.name ?? '', cached: cachedRecentIds.has(documentId),
      stored: isCitationRecord(meta?.citation) ? meta.citation : undefined };
  });
  const [stored, setStored] = useState(source.stored);
  const [detected, setDetected] = useState<DetectedCitation>();
  const [error, setError] = useState<'cite.notHere' | 'cite.failed'>();
  const [draft, setDraft] = useState<Partial<Record<CitationField, string>>>({});
  const [format, setFormat] = useState<'bibtex' | 'ris'>('bibtex');
  const [copied, confirm] = useCopyConfirmation();

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    let release: (() => void) | undefined;
    async function read() {
      let pdf = source.pdf;
      if (!pdf && !source.cached) {
        setError('cite.notHere');
        return empty;
      }
      const previous = cache.get(documentId);
      if (previous) return previous;
      if (!pdf) {
        const bytes = await readerStorage.getDocumentBytes(documentId);
        signal.throwIfAborted();
        if (!bytes) {
          setError('cite.notHere');
          return empty;
        }
        const { loadPdf } = await import('../../core/pdf/loadPdf');
        signal.throwIfAborted();
        const task = loadPdf(bytes);
        release = () => { void task.destroy().catch(() => {}); };
        pdf = await task.promise;
        signal.throwIfAborted();
        const proxy = pdf as typeof pdf & { destroy?(): Promise<void> };
        if (proxy.destroy) release = () => { void proxy.destroy!().catch(() => {}); };
      }
      const result = detectCitation(await loadFirstPages(pdf, signal), source.name);
      signal.throwIfAborted();
      cache.set(documentId, result);
      return result;
    }
    void read().then(result => { if (!signal.aborted) setDetected(result); }).catch(() => {
      if (signal.aborted) return;
      release?.();
      release = undefined;
      setError('cite.failed');
      setDetected(empty);
    });
    return () => { controller.abort(); release?.(); };
  }, [documentId, source]);

  const base = stored ?? detected?.record ?? empty.record;
  const value = (field: CitationField, record = base) =>
    field === 'authors' ? record.authors.join('; ') : String(record[field] ?? '');
  const input = (field: CitationField) => draft[field] ?? value(field);
  const year = Number(input('year'));
  const record = {
    ...base, ...draft, type: input('type') as CitationType,
    authors: draft.authors === undefined ? base.authors : draft.authors.split(';').map(name => name.trim()).filter(Boolean),
    year: year >= 1800 && year <= 2200 && Number.isInteger(year) ? year : undefined,
    key: input('key'),
  };
  if (!record.key) record.key = citationKey(record);
  const preview = format === 'bibtex' ? toBibTeX(record) : toRis(record);
  function done() {
    if (draft.year && !record.year) {
      dialog.current?.querySelector<HTMLInputElement>('#cite-year')?.reportValidity();
      return;
    }
    if (detected && fields.some(field => draft[field] !== undefined && value(field, record) !== value(field))) {
      const edited = fields.filter(field => draft[field] === undefined ? stored?.edited.includes(field)
        : error ? !!value(field, record) || stored?.edited.includes(field) : value(field, record) !== value(field, detected.record));
      patchDocumentMeta(documentId, { citation: { ...record, edited, updatedAt: Date.now() } });
    }
    onClose();
  }
  return <dialog ref={dialog} className="password-dialog cite-dialog scroll-area" aria-labelledby="cite-heading"
    onCancel={event => { event.preventDefault(); done(); }}>
    <h2 id="cite-heading">{t('cite.title')}</h2>
    {error && <p role="status">{t(error)}</p>}
    <div className="cite-fields">
      {fields.map(field => {
        const label = field === 'type' ? t('cite.type') : t(`cite.field.${field}`);
        const tag = detected?.found.includes(field) && !stored?.edited.includes(field) && draft[field] === undefined;
        const description = [field === 'authors' && t('cite.field.authorsHint'),
          tag && t('cite.detectedAria', { field: label })].filter(Boolean).join(' ');
        const props = {
          id: 'cite-' + field, value: input(field), disabled: !detected, 'aria-description': description || undefined,
          onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
            const raw = event.target.value;
            if (field === 'authors') {
              const names = raw.split(';');
              if (names.length > 100 || names.some(name => name.trim().length > 200)) return;
            }
            if (field === 'year' && /\D/.test(raw)) return;
            setDraft({ ...draft, [field]: field === 'key' ? raw.toLowerCase().replace(/[^a-z0-9_:-]/g, '') : raw });
          },
        };
        return <div key={field} className={['year','venue','volume','pages','doi','arxiv'].includes(field) ? '' : 'cite-wide'}>
          <label htmlFor={props.id}>{label}</label>
          <div className="cite-input">
            {field === 'type' ? <select {...props}>{types.map(id => <option key={id} value={id}>{t(`cite.type.${id}`)}</option>)}</select>
              : <input {...props} maxLength={field === 'title' ? 500 : field === 'authors' ? 20200 : field === 'key' ? 64 : field === 'year' ? 4 : 300}
                pattern={field === 'year' ? '(?:18[0-9]{2}|19[0-9]{2}|20[0-9]{2}|21[0-9]{2}|2200)' : undefined}
                inputMode={field === 'year' ? 'numeric' : undefined} />}
            {tag && <span aria-hidden="true">{t('cite.detected')}</span>}
          </div>
          {field === 'authors' && <small>{t('cite.field.authorsHint')}</small>}
        </div>;
      })}
    </div>
    <TextSwitcher name="cite-format" ariaLabel={t('cite.format')} active={format} setMode={setFormat}
      options={[{ id: 'bibtex', label: t('cite.bibtex') }, { id: 'ris', label: t('cite.ris') }]} />
    <pre className="cite-preview scroll-area" aria-label={t('cite.preview')} tabIndex={0}>{detected ? preview : t('cite.reading')}</pre>
    <footer>
      {stored && <button className="cite-reset" disabled={!detected} onClick={() => {
        patchDocumentMeta(documentId, { citation: { cleared: true, updatedAt: Date.now() } });
        setStored(undefined);
        setDraft({});
      }}>{t('cite.reset')}</button>}
      <button className="button" disabled={!detected} aria-label={t('cite.copyAria', { format: t(`cite.${format}`) })}
        onClick={async () => { if (await copyToClipboard(preview)) confirm(); }}>
        <CopyStateIcon copied={copied} />{t('app.copy')}
      </button>
      <button className="button primary" onClick={done}>{t('cite.done')}</button>
    </footer>
  </dialog>;
}
