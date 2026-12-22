import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { RefObject } from 'react';
import { Search } from 'lucide-react';
import type { ColorMeanings } from '../../core/phase28Contracts';
import { pageAtRatio } from '../../core/pdf/marginMarks';
import type { DocumentOffsets, MarginMark } from '../../core/pdf/marginMarks';
import { flattenSections, sectionAt } from '../../core/pdf/outlineSections';
import { getPageLabels } from '../../core/pdf/pageLabels';
import { createScrubPreview } from '../../core/pdf/scrubPreview';
import { rotateDimensions } from '../../core/pdf/zoom';
import { useI18n } from '../../i18n';
import type { OpenDocument } from '../../store/readerState';
import type { AnnotationColor } from '../../types';
import { Placeholder } from '../icons/craft';
import { MiddleEllipsisText } from '../layout/MiddleEllipsisText';
import { announce } from './skim/session';
import './scrub.css';

/** The band's width / height. */
export const SCRUB_BAND = 4 / 3;
const NEARBY = 3;
const PANE_MARGIN = 8;

/** Marks on the page nearest to `ratio`, in reading order. Section starts are the card's title, not marks. */
export function nearbyMarks(marks: readonly MarginMark[], ratio: number): MarginMark[] {
  return [...marks].sort((a, b) => Math.abs(a.ratio - ratio) - Math.abs(b.ratio - ratio))
    .slice(0, NEARBY).sort((a, b) => a.ratio - b.ratio);
}

/** Top of the band, as a fraction of the page: centred on the pointer and kept inside the page. */
export function bandTop(y: number, pageRatio: number) {
  const height = Math.min(1, 1 / (SCRUB_BAND * pageRatio));
  return Math.max(0, Math.min(1 - height, y - height / 2));
}

/**
 * Phase 28 W3 · what the reader would land on: the page around the pointer, its number, its section and what is marked
 * there. The rail moves it through `follow`, once a frame; it renders only when the page or the marks beside it change.
 */
export default function ScrubCard({ opened, offsets, railHeight, rotation, marks, current, at, follow, end }: {
  opened: OpenDocument;
  offsets: DocumentOffsets;
  railHeight: number;
  rotation: number;
  marks: readonly MarginMark[];
  /** The current search match or second-pass stop. */
  current?: MarginMark;
  at: RefObject<number | undefined>;
  follow: RefObject<((ratio: number) => void) | null>;
  end?: 'released' | 'cancelled';
}) {
  const { t, locale } = useI18n();
  const { pdfDoc, instance, pages, outline } = opened;
  const byPage = useMemo(() => {
    const map = new Map<number, MarginMark[]>();
    const add = (mark: MarginMark) => {
      const list = map.get(mark.target.page);
      if (list) list.push(mark);
      else map.set(mark.target.page, [mark]);
    };
    for (const mark of marks) if (mark.kind !== 'section' && mark.kind !== 'search') add(mark);
    if (current?.kind === 'search') add(current);
    return map;
  }, [marks, current]);
  const locate = (ratio: number) => {
    const { page, y } = pageAtRatio(offsets, ratio);
    return { page, y, near: nearbyMarks(byPage.get(page) ?? [], ratio) };
  };
  const [spot, setSpot] = useState(() => locate(at.current ?? 0));
  const { page, near } = spot;

  const sections = useMemo(() => flattenSections(outline, pages.length, 3), [outline, pages.length]);
  const section = sectionAt(sections, page)?.title;
  const [labels, setLabels] = useState<string[] | null>(null);
  const [meanings, setMeanings] = useState<ColorMeanings>({});
  useEffect(() => {
    let live = true;
    if (typeof pdfDoc.getPageLabels === 'function') void getPageLabels(pdfDoc).then(found => { if (live) setLabels(found); });
    // Colour meanings arrive with WP8. Until then the command answers with nothing and the rows show the words alone.
    import('../../core/commands/catalogue').then(({ runCommand }) =>
      runCommand('get_color_meanings', undefined, { documentId: opened.docMeta.id, locale })).then(
      found => { if (live && found) setMeanings(found as ColorMeanings); }, () => undefined);
    return () => { live = false; };
  }, [pdfDoc, opened.docMeta.id, locale]);
  const label = labels?.[page - 1];

  const rider = useRef<HTMLDivElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const stem = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const size = useRef({ stem: 0, card: 0 });
  const place = (ratio: number, page: number, y: number) => {
    // Centred on the picture and its caption, so the marks below come and go without moving it.
    const top = Math.max(PANE_MARGIN, Math.min(railHeight - size.current.card - PANE_MARGIN, ratio * railHeight - size.current.stem / 2));
    if (rider.current) rider.current.style.transform = `translateY(${top.toFixed(1)}px)`;
    const geometry = pages[page - 1];
    const { width, height } = geometry ? rotateDimensions(geometry, rotation) : { width: 8.5, height: 11 };
    if (canvas.current) canvas.current.style.transform = `translateY(${(-100 * bandTop(y, height / width)).toFixed(2)}%)`;
  };
  // After every render: measure, then catch up with the pointer, which may have moved on while the card was loading.
  useLayoutEffect(() => {
    size.current = { stem: stem.current?.offsetHeight ?? 0, card: card.current?.offsetHeight ?? 0 };
    const move = (ratio: number) => {
      const next = locate(ratio);
      place(ratio, next.page, next.y);
      setSpot(was => was.page === next.page && was.near.length === next.near.length
        && was.near.every((mark, index) => mark === next.near[index]) ? was : next);
    };
    follow.current = move;
    if (at.current !== undefined) move(at.current);
    return () => { if (follow.current === move) follow.current = null; };
  });

  const preview = useMemo(() => createScrubPreview({
    doc: pdfDoc, docInstance: instance, rotation, suppressMarkupAnnotations: Boolean(opened.docMeta.pdfAnnotationsSuppressed),
  }), [pdfDoc, instance, rotation, opened.docMeta.pdfAnnotationsSuppressed]);
  const [drawn, setDrawn] = useState<number>();
  useEffect(() => {
    let live = true;
    void preview.request(page, { top: 0, height: 1 }).then(bitmap => {
      if (!bitmap) return;
      const node = canvas.current;
      if (live && node) {
        node.width = bitmap.width;
        node.height = bitmap.height;
        node.getContext('2d')?.drawImage(bitmap, 0, 0);
        setDrawn(page);
      }
      bitmap.close();
    });
    return () => {
      live = false;
      // The page the reader lands on needs the renderer more than this card does.
      preview.cancel();
    };
  }, [preview, page]);

  useEffect(() => {
    if (end === 'cancelled') announce(t('scrub.cancelled'));
    if (end) preview.cancel();
  }, [end, preview, t]);

  const [folio, ...total] = t('scrub.page', { page, total: pages.length }).split(' / ');
  return <div className="scrub-rider" ref={rider}>
    <div className="scrub-card" ref={card} data-state={end ? 'leaving' : 'entering'}>
      <div ref={stem}>
        <div className="scrub-band">
          <span className="scrub-type-lines" />
          <canvas className="bitmap" ref={canvas} hidden={drawn !== page} />
        </div>
        <div className="scrub-meta">
          <span><b>{folio}</b>{total.length > 0 && ` / ${total.join(' / ')}`}</span>
          {label && label !== String(page) && <span>{t('scrub.printed', { label })}</span>}
        </div>
        {sections.length > 0 && <div className="scrub-section">{section && <MiddleEllipsisText name={section} />}</div>}
      </div>
      {near.length > 0 && <ul className="scrub-marks">
        {near.map((mark, index) => <li key={`${mark.kind}:${mark.key ?? index}`} data-kind={mark.kind}>
          {mark.kind === 'placeholder' ? <Placeholder size={12} /> : mark.kind === 'search' ? <Search size={12} />
            : <i data-color={mark.color} />}
          <span>
            {mark.kind === 'annotation' && meanings[mark.color as AnnotationColor] && <><em>{meanings[mark.color as AnnotationColor]}</em> </>}
            {mark.kind === 'search' ? mark.label : mark.text}
          </span>
        </li>)}
      </ul>}
    </div>
  </div>;
}
