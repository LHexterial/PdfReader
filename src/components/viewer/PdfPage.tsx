import { memo, useLayoutEffect, useRef, useState } from 'react';
import { TextLayer } from 'pdfjs-dist';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { denormalizeRect } from '../../core/pdf/annotationCoords';
import { isCancelled, renderBitmap } from '../../core/pdf/render';
import pdfRenderScheduler from '../../core/pdf/renderScheduler';
import { decorateMatches, TEXT_OPTIONS } from '../../core/pdf/search';
import type { IndexedMatch } from '../../core/pdf/search';
import type { PageGeometry } from '../../core/pdf/document';
import { normalizeRotation, rotateDimensions } from '../../core/pdf/zoom';
import type { useI18n } from '../../i18n';
import type { NormalizedRect } from '../../types';
import { AnnotationLayer } from './AnnotationLayer';
import { GlossLayer } from './GlossLayer';
import { LinkLayer } from './LinkLayer';
import { rectStyle } from './overlayPosition';
import { registerTextLayer } from './textSelectionManager';

interface PageProps {
  doc: PDFDocumentProxy;
  documentId: string;
  number: number;
  geometry: PageGeometry;
  scale: number;
  rotation: number;
  dpr: number;
  active: boolean;
  t: ReturnType<typeof useI18n>['t'];
  deferTextLayer: boolean;
  getRenderPriority: (pageNumber: number) => number;
  suppressMarkupAnnotations?: boolean;
  matches?: IndexedMatch[];
  activeMatch: string | null;
  onMatchReady: (id: string, mark: HTMLElement) => void;
  pulseRect?: NormalizedRect;
  pulseSequence?: number;
}

const noMatches: IndexedMatch[] = [];
const ZOOM_RENDER_DELAY = 60;

function clearPreview(canvas: HTMLCanvasElement, preview: HTMLCanvasElement) {
  delete canvas.dataset.rendering;
  preview.hidden = true;
  preview.width = 0;
  preview.height = 0;
}

export const PdfPage = memo(function PdfPage(props: PageProps) {
  const { documentId, geometry, number, scale, rotation, active, t } = props;
  const { width, height } = rotateDimensions(geometry, rotation);
  const effectiveRotation = normalizeRotation(geometry.rotation + rotation);
  const [pointed, setPointed] = useState(false);
  const prioritizeLayers = () => setPointed(true);
  return (
    <div
      className="pdf-page"
      data-page-number={number}
      aria-label={t('viewer.pageAria', { page: number })}
      style={{ width: width * scale, height: height * scale }}
      onPointerEnter={prioritizeLayers}
      onPointerDown={prioritizeLayers}
      onPointerLeave={() => setPointed(false)}
    >
      {active && <>
        <RenderedPage {...props} deferTextLayer={props.deferTextLayer && !pointed} />
        <AnnotationLayer documentId={documentId} pageNumber={number} rotation={effectiveRotation} />
        <GlossLayer documentId={documentId} pageNumber={number} rotation={effectiveRotation} />
      </>}
      {props.pulseRect && <div className="paragraph-pulse" aria-hidden="true" key={props.pulseSequence}
        style={rectStyle(denormalizeRect(props.pulseRect, effectiveRotation))} />}
    </div>
  );
});

function RenderedPage(props: PageProps) {
  const { doc, number, scale, rotation, dpr, suppressMarkupAnnotations = false, getRenderPriority, t } = props;
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const previewRef = useRef<HTMLCanvasElement>(null);
  const bitmap = useRef({ drawn: false, scale, suppressMarkupAnnotations });
  const [failed, setFailed] = useState(false);
  const showLayers = !props.deferTextLayer || Boolean(props.activeMatch);
  const [layers, setLayers] = useState(() => ({ doc, number, scale, rotation, text: showLayers, links: showLayers }));
  const samePage = layers.doc === doc && layers.number === number;
  if (!samePage || layers.scale !== scale || layers.rotation !== rotation || (showLayers && !layers.text)) {
    // Once admitted, keep the layers for this page while scrolling resumes.
    setLayers({ doc, number, scale, rotation, text: showLayers, links: showLayers || (samePage && layers.links) });
  }

  useLayoutEffect(() => {
    const canvas = canvasRef.current!;
    const preview = previewRef.current!;
    let live = true;
    let timer: number | undefined;
    let scheduled: ReturnType<typeof pdfRenderScheduler.schedule> | undefined;
    setFailed(false);

    const previous = bitmap.current;
    const updatingBitmap = previous.suppressMarkupAnnotations === suppressMarkupAnnotations
      && (previous.drawn || !preview.hidden);
    if (!updatingBitmap) {
      clearPreview(canvas, preview);
      previous.drawn = false;
    } else if (preview.hidden && canvas.width && canvas.height) {
      try {
        preview.width = canvas.width;
        preview.height = canvas.height;
        const context = preview.getContext('2d');
        if (context) {
          context.drawImage(canvas, 0, 0);
          preview.hidden = false;
          canvas.dataset.rendering = 'true';
        } else {
          clearPreview(canvas, preview);
        }
      } catch {
        clearPreview(canvas, preview);
      }
    }
    const debounce = updatingBitmap && previous.scale !== scale;
    previous.scale = scale;
    previous.suppressMarkupAnnotations = suppressMarkupAnnotations;

    async function renderPage(signal: AbortSignal) {
      const page = await doc.getPage(number);
      signal.throwIfAborted();
      const viewport = page.getViewport({ scale, rotation: normalizeRotation(page.rotate + rotation) });
      bitmap.current.drawn = false;
      const task = renderBitmap(page, canvas, viewport, dpr, suppressMarkupAnnotations);
      const cancel = () => task.cancel();
      signal.addEventListener('abort', cancel, { once: true });
      try {
        await task.promise;
        signal.throwIfAborted();
        bitmap.current.drawn = true;
        clearPreview(canvas, preview);
      } finally {
        signal.removeEventListener('abort', cancel);
      }
    }

    function startRender() {
      scheduled = pdfRenderScheduler.schedule({ getPriority: () => getRenderPriority(number), run: renderPage });
      void scheduled.promise.catch((error: unknown) => {
        if (live && !isCancelled(error)) setFailed(true);
      });
    }
    if (debounce) timer = window.setTimeout(startRender, ZOOM_RENDER_DELAY);
    else startRender();

    return () => {
      live = false;
      window.clearTimeout(timer);
      scheduled?.cancel();
    };
  }, [doc, number, scale, rotation, dpr, suppressMarkupAnnotations, getRenderPriority]);

  useLayoutEffect(() => {
    const canvas = canvasRef.current!;
    const preview = previewRef.current!;
    return () => {
      bitmap.current.drawn = false;
      clearPreview(canvas, preview);
      canvas.width = 0;
      canvas.height = 0;
    };
  }, [doc, number, rotation]);

  return (
    <>
      <canvas className="pdf-canvas" ref={canvasRef} aria-hidden="true" />
      <canvas className="pdf-canvas-preview" ref={previewRef} aria-hidden="true" hidden />
      {layers.text && <PageTextLayer {...props} />}
      {layers.links && <LinkLayer doc={doc} pageNumber={number} rotation={normalizeRotation(props.geometry.rotation + rotation)} />}
      {failed && <div className="page-error" role="status">{t('error.pageRenderFailed', { page: number })}</div>}
    </>
  );
}

function PageTextLayer({
  doc, number, scale, rotation, matches = noMatches, activeMatch, onMatchReady,
}: PageProps) {
  const textRef = useRef<HTMLDivElement>(null);
  const [readyLayer, setReadyLayer] = useState<TextLayer | null>(null);

  useLayoutEffect(() => {
    const text = textRef.current!;
    let live = true;
    let layer: TextLayer | undefined;
    let unregisterTextLayer: (() => void) | undefined;
    setReadyLayer(null);

    void doc.getPage(number).then(async (page) => {
      if (!live) return;
      const viewport = page.getViewport({ scale, rotation: normalizeRotation(page.rotate + rotation) });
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
      unregisterTextLayer = registerTextLayer(text, end);
      setReadyLayer(layer);
    }).catch(() => {
      // A malformed text stream should leave the bitmap readable.
      if (live) text.replaceChildren();
    });

    return () => {
      live = false;
      layer?.cancel();
      unregisterTextLayer?.();
      text.replaceChildren();
      text.removeAttribute('data-main-rotation');
    };
  }, [doc, number, scale, rotation]);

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

  return <div className="textLayer" ref={textRef} />;
}
