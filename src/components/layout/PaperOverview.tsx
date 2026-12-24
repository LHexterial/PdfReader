import { ConnectionsLine } from './ConnectionsLine';
import { lazy, Suspense, useEffect, useId, useMemo, useState } from 'react';
import { flushSync } from 'react-dom';
import { ChevronDown } from 'lucide-react';
import { warmConnections } from '../../core/links/useConnections';
import { extractAbstract } from '../../core/pdf/abstract';
import { detectCitation, loadFirstPages } from '../../core/pdf/citationMeta';
import { detectedCitations } from '../../core/pdf/detectedCitations';
import { flattenSections } from '../../core/pdf/outlineSections';
import { loadPageText } from '../../core/pdf/pageText';
import { getReferenceIndex, referenceKey } from '../../core/pdf/referenceIndex';
import type { ReferenceIndex } from '../../core/pdf/referenceIndex';
import { MIN_PACE_SAMPLES } from '../../core/reading/pace';
import { useI18n } from '../../i18n';
import { openCite } from '../../store/citeView';
import { setOutlineMode } from '../../store/glossaryView';
import { openFigures } from '../../store/pagesView';
import type { OpenDocument } from '../../store/readerState';
import { useReadingPace } from '../../store/readingPace';
import { toggleSkim } from '../../store/skimView';
import { useGlossary } from '../../store/useGlossary';
import { useReaderActions, useReaderSelector } from '../../store/useReaderStore';
import type { OutlineItem } from '../../types';
import { isCitationRecord, type CitationRecord, type DetectedCitation } from '../../types/citation';
import { formatBytes } from '../../utils/format';
import { slideRows } from '../../utils/listMotion';
import { DocumentFacts } from './RightInspector';
import './overview.css';

const ReadingLevelRow = lazy(() => import('./ReadingLevel').then(({ ReadingLevelRow: Component }) => ({ default: Component })));

type Citation = DetectedCitation['record'] | CitationRecord;
interface Head { citation?: Citation; abstract?: string; version?: string }

function headings(outline: readonly OutlineItem[]) {
  const result: { pageNumber: number; top: number; title: string }[] = [];
  const visit = (items: readonly OutlineItem[]) => items.forEach(item => {
    if (item.pageNumber !== null && item.pageNumber <= 2 && item.top !== undefined) {
      result.push({ pageNumber: item.pageNumber, top: item.top, title: item.title });
    }
    visit(item.items);
  });
  visit(outline);
  return result;
}

async function readHead(opened: OpenDocument, signal: AbortSignal): Promise<Head> {
  const { pdfDoc, docMeta, outline } = opened;
  const citation = async (): Promise<Citation | undefined> => {
    if (isCitationRecord(docMeta.citation)) return docMeta.citation;
    const cached = detectedCitations.get(docMeta.id);
    if (cached) return cached.record;
    const detected = detectCitation(await loadFirstPages(pdfDoc, signal), docMeta.name);
    detectedCitations.set(docMeta.id, detected);
    return detected.record;
  };
  const abstract = async () => {
    const pages = await Promise.all([1, 2].filter(page => page <= pdfDoc.numPages)
      .map(page => loadPageText(pdfDoc, opened.instance, page, signal)));
    // The fallback paragraph can still open with its own label ("Abstract—…"); the disclosure already names it.
    return extractAbstract(pages, headings(outline))?.text.replace(/^\s*(?:abstract\b|摘要)[\s:：—–.-]*/iu, '');
  };
  const version = async () => {
    const { info } = await pdfDoc.getMetadata();
    const value = (info as Record<string, unknown> | undefined)?.PDFFormatVersion;
    return typeof value === 'string' && /^\d\.\d$/.test(value) ? value : undefined;
  };
  // Each part fails alone: a paper without metadata still gets its counts and file line.
  const quietly = <T,>(part: Promise<T>) => part.catch(() => undefined);
  // The connections are waited for with the rest, so that their line comes in with the head.
  const [cite, text, pdfVersion] = await Promise.all([quietly(citation()), quietly(abstract()), quietly(version()), quietly(warmConnections())]);
  signal.throwIfAborted();
  return { citation: cite, abstract: text, version: pdfVersion };
}

/** What the head needs, read while the pointer is still on its way to the button. */
const warmHeads = new WeakMap<OpenDocument, Head>();
export async function warmOverview(opened: OpenDocument) {
  if (!warmHeads.has(opened)) warmHeads.set(opened, await readHead(opened, new AbortController().signal));
}

/**
 * Phase 24 W5 · About this document: the paper's title, authors and abstract, counts that open their views, the
 * reading time at the reader's pace, and the file's facts. Everything is read locally when Document details opens.
 */
export default function PaperOverview({ opened }: { opened: OpenDocument }) {
  const { t, locale } = useI18n();
  const { goToPage, setLeftTab } = useReaderActions();
  const currentPage = useReaderSelector(({ state }) => state.currentPage);
  const pace = useReadingPace();
  const terms = useGlossary(opened.docMeta.id);
  const [head, setHead] = useState<Head | undefined>(() => warmHeads.get(opened));
  const [index, setIndex] = useState<ReferenceIndex | null>();
  const [abstractOpen, setAbstractOpen] = useState(false);
  const abstractId = useId();
  const { docMeta, outline } = opened;
  const numPages = docMeta.numPages;

  useEffect(() => {
    const controller = new AbortController();
    void readHead(opened, controller.signal).then(setHead, () => {
      if (!controller.signal.aborted) setHead({});
    });
    void getReferenceIndex(opened.pdfDoc, opened.instance).then(setIndex, () => {
      if (!controller.signal.aborted) setIndex(null);
    });
    return () => controller.abort();
  }, [opened]);

  const numbers = useMemo(() => new Intl.NumberFormat(locale), [locale]);
  const counts = useMemo(() => {
    if (index === undefined) return undefined;
    const figures = index?.figures ?? [];
    const references = [...index?.entries.values() ?? []].filter(entry => entry.kind === 'reference');
    const first = index?.entries.get(referenceKey('reference', '1'))
      ?? references.sort((a, b) => a.pageNumber - b.pageNumber || a.top - b.top)[0];
    return {
      sections: flattenSections(outline, numPages, 0).length,
      figures: figures.filter(entry => entry.kind === 'figure').length,
      tables: figures.filter(entry => entry.kind === 'table').length,
      references: references.length,
      first,
    };
  }, [index, outline, numPages]);

  type Countable = 'pages' | 'sections' | 'figures' | 'tables' | 'references' | 'terms';
  const plural = (key: Countable, count: number) =>
    t(count === 1 ? `overview.${key}One` : `overview.${key}`, { count: numbers.format(count) });

  const time = useMemo(() => {
    if (!pace || pace.samples < MIN_PACE_SAMPLES) return undefined;
    const pages = currentPage < 2 ? numPages : numPages - currentPage + 1;
    let minutes = Math.max(1, Math.round(pace.secondsPerPage * pages / 60));
    if (minutes > 60) minutes = Math.round(minutes / 5) * 5;
    const label = minutes < 60 ? t('library.durationMinutes', { minutes })
      : t('library.durationHours', { hours: Math.floor(minutes / 60), minutes: minutes % 60 });
    return t(currentPage < 2 ? 'overview.timeTotal' : 'overview.timeLeft', { time: label });
  }, [pace, currentPage, numPages, t]);

  // The head (title to abstract) paints once its inputs are read, so it grows once and never shifts again.
  if (!head) return <>
    <DocumentFacts opened={opened} />
    <div className="level-row-placeholder" aria-hidden="true" style={{ minHeight: 'var(--control-lg)' }} />
  </>;

  const { citation, abstract, version } = head;
  const detected = citation?.title.trim() ? citation : undefined;
  const title = detected?.title ?? docMeta.name.replace(/\.pdf$/i, '');
  const authors = detected?.authors ?? [];
  const separator = locale.startsWith('zh') ? '、' : ', ';
  const authorLine = authors.length > 3
    ? `${authors.slice(0, 3).join(separator)} ${t('overview.andMore', { count: numbers.format(authors.length - 3) })}`
    : authors.join(separator);
  const venue = detected ? [detected.venue, detected.year?.toString(), detected.arxiv && `arXiv ${detected.arxiv}`]
    .filter(Boolean).join(' · ') : '';
  const added = docMeta.addedAt ?? docMeta.lastOpenedAt;
  const date = new Intl.DateTimeFormat(locale, {
    day: 'numeric', month: 'short',
    year: new Date(added).getFullYear() === new Date().getFullYear() ? undefined : 'numeric',
  }).format(added);
  const size = formatBytes(docMeta.size);
  const link = (label: string, run: () => void) =>
    <button type="button" className="overview-link hit" onClick={run}>{label}</button>;
  const first = counts?.first;
  const countItems = counts && [
    <span key="pages">{plural('pages', numPages)}</span>,
    counts.sections > 0 && link(plural('sections', counts.sections), () => {
      setOutlineMode(docMeta.id, 'contents');
      setLeftTab('outline');
    }),
    counts.figures > 0 && link(plural('figures', counts.figures), () => openFigures({ filter: 'figure' })),
    counts.tables > 0 && link(plural('tables', counts.tables), () => openFigures({ filter: 'table' })),
    counts.references > 0 && first && link(plural('references', counts.references), () => {
      goToPage(first.pageNumber, { x: 0.08, y: first.top, width: 0.84, height: Math.min(0.02, 1 - first.top) }, true);
    }),
    terms.length > 0 && link(plural('terms', terms.length), () => {
      setOutlineMode(docMeta.id, 'glossary');
      setLeftTab('outline');
    }),
  ].filter(Boolean);

  return <div className="paper-overview" role="group" aria-label={t('overview.title')}>
    <h3 className="overview-title">{title}</h3>
    {authorLine && <p className="overview-authors">{authorLine}</p>}
    {venue && <p className="overview-venue">{venue}</p>}
    {abstract && <div className="overview-abstract">
      <button type="button" className="overview-disclosure hit" aria-expanded={abstractOpen} aria-controls={abstractId}
        onClick={event => slideRows(event.currentTarget.parentElement!, () => flushSync(() => setAbstractOpen(!abstractOpen)))}>
        <ChevronDown aria-hidden="true" />{t('overview.abstract')}
      </button>
      <p id={abstractId} className="overview-abstract-text" hidden={!abstractOpen}>{abstract}</p>
    </div>}
    <div className="overview-counts" role="group" aria-label={t('overview.countsLabel')} aria-busy={!countItems || undefined}>
      {countItems?.map((item, i) => <span key={i}>{i > 0 && <span aria-hidden="true"> · </span>}{item}</span>)}
    </div>
    <ConnectionsLine documentId={docMeta.id} />
    {time && <p className="overview-time">{time}</p>}
    <Suspense fallback={<div className="level-row-placeholder" aria-hidden="true" style={{ minHeight: 'var(--control-lg)' }} />}>
      <ReadingLevelRow opened={opened} open />
    </Suspense>
    <div className="overview-actions">
      <button type="button" className="button secondary" onClick={() => openCite(docMeta.id)}>
        {t('cite.title')}
      </button>
      <button type="button" className="button secondary" aria-keyshortcuts="Shift+S" onClick={() => toggleSkim(undefined)}>
        {t('overview.skim')}<kbd aria-hidden="true">⇧S</kbd>
      </button>
    </div>
    <p className="overview-file">{version
      ? t('overview.file', { size, version, date })
      : t('overview.fileNoVersion', { size, date })}</p>
  </div>;
}
