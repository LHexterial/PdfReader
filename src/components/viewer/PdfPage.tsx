import { memo, useLayoutEffect, useRef, useState } from 'react';
import { TextLayer } from 'pdfjs-dist';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { denormalizeRect } from '../../core/pdf/annotationCoords';
import { isCancelled, renderBitmap } from '../../core/pdf/render';
import { decorateMatches, TEXT_OPTIONS } from '../../core/pdf/search';
import type { IndexedMatch } from '../../core/pdf/search';
import type { PageGeometry } from '../../core/pdf/document';
import { normalizeRotation, rotateDimensions } from '../../core/pdf/zoom';
import { useI18n } from '../../i18n';
import type { NormalizedRect } from '../../types';
import { AnnotationLayer } from './AnnotationLayer';
import { GlossLayer } from './GlossLayer';
import { LinkLayer } from './LinkLayer';
import { rectStyle } from './overlayPosition';

interface PageProps {
  doc: PDFDocumentProxy;
  documentId: string;
  number: number;
  geometry: PageGeometry;
  scale: number;
  rotation: number;
  dpr: number;
  active: boolean;
  suppressMarkupAnnotations?: boolean;
  matches?: IndexedMatch[];
  activeMatch: string | null;
  onMatchReady: (id: string, mark: HTMLElement) => void;
  pulseRect?: NormalizedRect;
  pulseSequence?: number;
}

const noMatches: IndexedMatch[] = [];

export const PdfPage = memo(function PdfPage(props: PageProps) {
  const { documentId, geometry, number, scale, rotation, active } = props;
  const { width, height } = rotateDimensions(geometry, rotation);
  const effectiveRotation = normalizeRotation(geometry.rotation + rotation);
  return (
    <div
      className="pdf-page"
      data-page-number={number}
      aria-label={`Page ${number}`}
      style={{ width: width * scale, height: height * scale }}
    >
      {active && <>
        <RenderedPage {...props} />
        <LinkLayer doc={props.doc} pageNumber={number} rotation={effectiveRotation} />
        <AnnotationLayer documentId={documentId} pageNumber={number} rotation={effectiveRotation} />
        <GlossLayer documentId={documentId} pageNumber={number} rotation={effectiveRotation} />
      </>}
      {props.pulseRect && <div className="paragraph-pulse" aria-hidden="true" key={props.pulseSequence}
        style={rectStyle(denormalizeRect(props.pulseRect, effectiveRotation))} />}
    </div>
  );
});

function RenderedPage({
  doc, number, scale, rotation, dpr, suppressMarkupAnnotations = false, matches = noMatches, activeMatch, onMatchReady,
}: PageProps) {
  const { t } = useI18n();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const textRef = useRef<HTMLDivElement>(null);
  const [readyLayer, setReadyLayer] = useState<TextLayer | null>(null);
  const [failed, setFailed] = useState(false);

  useLayoutEffect(() => {
    const canvas = canvasRef.current!;
    const text = textRef.current!;
    let live = true;
    let task: ReturnType<typeof renderBitmap> | undefined;
    let layer: TextLayer | undefined;
    setReadyLayer(null);
    setFailed(false);

    void doc.getPage(number).then(async (page) => {
      if (!live) return;
      const viewport = page.getViewport({ scale, rotation: normalizeRotation(page.rotate + rotation) });
      task = renderBitmap(page, canvas, viewport, dpr, suppressMarkupAnnotations);

      const renderText = async () => {
        text.style.setProperty('--scale-factor', String(viewport.scale));
        text.style.setProperty('--user-unit', String(viewport.userUnit));
        layer = new TextLayer({ container: text, viewport, textContentSource: page.streamTextContent(TEXT_OPTIONS) });
        // TextLayer is sized in unrotated CSS coordinates. Keep its fractional
        // dimensions identical to Canvas and let the official rotation map the bounds.
        const sideways = viewport.rotation % 180 !== 0;
        text.style.width = `${sideways ? viewport.height : viewport.width}px`;
        text.style.height = `${sideways ? viewport.width : viewport.height}px`;
        await layer.render();
        if (!live) return;
        const end = document.createElement('div');
        end.className = 'end-of-content';
        text.append(end);
        setReadyLayer(layer);
      };

      await Promise.all([
        task.promise,
        // A malformed text stream should leave the bitmap readable.
        renderText().catch(() => {
          if (live) text.replaceChildren();
        }),
      ]);
    }).catch((error: unknown) => {
      if (live && !isCancelled(error)) setFailed(true);
    });

    return () => {
      live = false;
      task?.cancel();
      layer?.cancel();
      canvas.width = 0;
      canvas.height = 0;
      text.replaceChildren();
      text.removeAttribute('data-main-rotation');
    };
  }, [doc, number, scale, rotation, dpr, suppressMarkupAnnotations]);

  useLayoutEffect(() => {
    if (!readyLayer || !matches.length) return;
    const { textDivs, textContentItemsStr } = readyLayer;
    const modified = decorateMatches(textDivs, textContentItemsStr, matches, activeMatch);
    const mark = textRef.current?.querySelector<HTMLElement>('.pdf-match.active');
    const frame = mark && activeMatch
      ? requestAnimationFrame(() => onMatchReady(activeMatch, mark))
      : null;
    return () => {
      if (frame !== null) cancelAnimationFrame(frame);
      for (const div of modified) div.textContent = div.textContent ?? '';
    };
  }, [readyLayer, matches, activeMatch, onMatchReady]);

  return (
    <>
      <canvas className="pdf-canvas" ref={canvasRef} aria-hidden="true" />
      <div
        className="textLayer"
        ref={textRef}
        onPointerDown={(event) => event.currentTarget.classList.add('selecting')}
        onPointerUp={(event) => event.currentTarget.classList.remove('selecting')}
        onPointerLeave={(event) => event.currentTarget.classList.remove('selecting')}
        onPointerCancel={(event) => event.currentTarget.classList.remove('selecting')}
      />
      {failed && <div className="page-error" role="status">{t('error.pageRenderFailed', { page: number })}</div>}
    </>
  );
}
