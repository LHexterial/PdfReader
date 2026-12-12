import { useEffect, useRef, useState } from 'react';
import { FileText } from 'lucide-react';
import { useI18n } from '../../i18n';
import type { OpenDocument } from '../../store/readerState';
import { renderBitmap } from '../../core/pdf/render';
import { normalizeRotation, rotateDimensions } from '../../core/pdf/zoom';
import './Thumbnails.css';

const THUMB_WIDTH = 91;
const THUMB_HEIGHT = 118;

export function Thumbnails({ opened, currentPage, rotation, goToPage }: {
  opened: OpenDocument;
  currentPage: number;
  rotation: number;
  goToPage: (page: number) => void;
}) {
  const { t } = useI18n();
  const grid = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState<Set<number>>(() => new Set());

  useEffect(() => {
    const node = grid.current!;
    const root = node.closest('.sidebar-content');
    const observer = new IntersectionObserver((entries) => {
      setVisible((previous) => {
        const next = new Set(previous);
        for (const entry of entries) {
          const number = Number((entry.target as HTMLElement).dataset.thumbnail);
          if (entry.isIntersecting) next.add(number);
          else next.delete(number);
        }
        return next;
      });
    }, { root, rootMargin: '230px 0px' });
    for (const thumb of node.querySelectorAll('[data-thumbnail]')) observer.observe(thumb);
    return () => observer.disconnect();
    // Not `opened` itself: it changes with document metadata and outline, which leave the pages as they are.
  }, [opened.instance, opened.pages]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      grid.current?.querySelector('[aria-current="page"]')?.scrollIntoView?.({ block: 'nearest' });
    }, 180);
    return () => window.clearTimeout(timer);
  }, [currentPage]);

  return <div className="thumbnail-grid" ref={grid}>
    {opened.pages.map((page, index) => {
      const number = index + 1;
      const dimensions = rotateDimensions(page, rotation);
      const scale = Math.min(THUMB_WIDTH / dimensions.width, THUMB_HEIGHT / dimensions.height);
      return <button type="button" className="thumbnail" key={number} data-thumbnail={number}
        aria-label={t('nav.goToPageAria', { page: number })} aria-current={number === currentPage ? 'page' : undefined}
        onClick={() => goToPage(number)}>
        <span className="thumb-frame">
          <span className="thumb-paper" style={{ width: dimensions.width * scale, height: dimensions.height * scale }}>
            {visible.has(number)
              ? <ThumbnailCanvas key={rotation} doc={opened.pdfDoc} number={number} rotation={rotation} scale={scale} />
              : <ThumbnailPlaceholder />}
          </span>
          <span className="thumb-number">{number}</span>
        </span>
      </button>;
    })}
  </div>;
}

function ThumbnailPlaceholder() {
  return <span className="thumb-type-lines" aria-hidden="true" />;
}

function ThumbnailCanvas({ doc, number, rotation, scale }: {
  doc: OpenDocument['pdfDoc']; number: number; rotation: number; scale: number;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [status, setStatus] = useState<'waiting' | 'ready' | 'failed'>('waiting');
  useEffect(() => {
    const canvas = ref.current!;
    let live = true;
    let task: ReturnType<typeof renderBitmap> | undefined;
    void doc.getPage(number).then((page) => {
      if (!live) return;
      const viewport = page.getViewport({ scale, rotation: normalizeRotation(page.rotate + rotation) });
      task = renderBitmap(page, canvas, viewport, Math.min(window.devicePixelRatio || 1, 1.5));
      return task.promise;
    }).then(() => {
      if (live) setStatus('ready');
    }).catch(() => {
      if (live) {
        setStatus('failed');
        canvas.width = 0;
        canvas.height = 0;
      }
    });
    return () => {
      live = false;
      task?.cancel();
      canvas.width = 0;
      canvas.height = 0;
    };
  }, [doc, number, rotation, scale]);
  return <>
    {status === 'waiting' && <ThumbnailPlaceholder />}
    {status === 'failed' && <FileText aria-hidden="true" />}
    <canvas aria-hidden="true" hidden={status !== 'ready'} ref={ref} />
  </>;
}
