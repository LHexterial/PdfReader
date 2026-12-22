import type { ScrollDirection } from './forwardPreload';
import { traceReading } from '../../core/pdf/readingTrace';
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { CSSProperties } from 'react';
import { TextLayer } from 'pdfjs-dist';
import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';
import { denormalizeRect } from '../../core/pdf/annotationCoords';
import pageRenderCache, { supportsBitmapCache } from '../../core/pdf/pageRenderCache';
import type { PageRenderKey } from '../../core/pdf/pageRenderCache';
import { isCancelled, renderBitmap } from '../../core/pdf/render';
import pdfRenderScheduler from '../../core/pdf/renderScheduler';
import { decorateMatches, TEXT_OPTIONS } from '../../core/pdf/search';
import type { IndexedMatch } from '../../core/pdf/search';
import type { PageGeometry } from '../../core/pdf/document';
import { normalizeRotation, rotateDimensions } from '../../core/pdf/zoom';
import type { useI18n } from '../../i18n';
import { useAnnotationActions } from '../../store/useAnnotationStore';
import type { KeepFigureColors, NormalizedRect } from '../../types';
import { FigureColorLayer, PAINT_EVENT } from './FigureColorLayer';
import { AnnotationLayer } from './AnnotationLayer';
import { BookmarkRibbon } from './BookmarkRibbon';
import { GlossLayer } from './GlossLayer';
import { LinkLayer } from './LinkLayer';
import { TornPage } from './TornPage';
import { PageSkeleton } from './PageSkeleton';
import { Presence } from '../../utils/presence';
import { rectStyle } from './overlayPosition';
import {
  clearPaneScrolling, isPaneJumping, isAnyPaneScrolling, isAnyPaneZooming, isPaneScrolling, isPaneZooming, subscribeScrollActivity,
} from './scrollActivity';
import { registerTextLayer } from './textSelectionManager';

interface PageProps {
  doc: PDFDocumentProxy;
  docInstance: number;
  documentId: string;
  number: number;
  geometry: PageGeometry;
  scale: number;
  rotation: number;
  dpr: number;
  active: boolean;
  isVisible: boolean;
  paneScrollKey: string;
  t: ReturnType<typeof useI18n>['t'];
  direction?: ScrollDirection;
  getRenderPriority: (pageNumber: number) => number;
  suppressMarkupAnnotations?: boolean;
  matches?: IndexedMatch[];
  activeMatch: string | null;
  onMatchReady: (id: string, mark: HTMLElement) => void;
  pulseRect?: NormalizedRect;
  pulseSequence?: number;
  /** Normalized vertical position of the "you were here" line, shown once after resuming. */
  resumeMarkerY?: number;
  resumeMarkerKey?: number;
  /** Saved-word glosses fade with repeated exposure (Phase 12). */
  fadingGloss?: boolean;
  /** Phase 13: recognise "Figure 3" / "[12]" in the text layer and preview their targets. */
  textReferences?: boolean;
  /** Phase 15: on night paper, which figures keep their colors ('off' elsewhere). */
  figureColors?: KeepFigureColors;
}

type CanvasProps = Pick<PageProps, 'doc' | 'docInstance' | 'number' | 'scale' | 'rotation' | 'dpr'
  | 'isVisible' | 'direction' | 'paneScrollKey' | 'getRenderPriority' | 'suppressMarkupAnnotations' | 't' | 'figureColors'> & {
    /** Page rotation plus view rotation, for the placeholder lines. */
    pageRotation: number;
  };

interface CanvasStage {
  front: HTMLCanvasElement;
  back: HTMLCanvasElement;
  drawnKey?: { suppressMarkupAnnotations: boolean; scaleKey?: string; dpr?: number; preview?: boolean };
}

const noMatches: IndexedMatch[] = [];
const BUTTON_ZOOM_RENDER_DELAY = 60;
const pointerActivatedDocs = new Set<number>();

export function markPointerActivatedDoc(docInstance: number) {
  pointerActivatedDocs.add(docInstance);
}

pageRenderCache.onDocumentCleared((docInstance) => {
  if (docInstance === undefined) pointerActivatedDocs.clear();
  else pointerActivatedDocs.delete(docInstance);
});

function clearCanvas(canvas: HTMLCanvasElement) {
  canvas.width = 0;
  canvas.height = 0;
}

function deferBitmapCapture(capture: () => void) {
  let cancelIdle: (() => void) | undefined;
  let unsubscribe: (() => void) | undefined;

  function captureWhenIdle() {
    if (isAnyPaneScrolling() || isAnyPaneZooming()) {
      unsubscribe ??= subscribeScrollActivity(captureWhenIdle);
      return;
    }
    unsubscribe?.();
    unsubscribe = undefined;
    const run = () => {
      cancelIdle = undefined;
      if (isAnyPaneScrolling() || isAnyPaneZooming()) captureWhenIdle();
      else capture();
    };
    if (typeof window.requestIdleCallback === 'function') {
      const id = window.requestIdleCallback(run);
      cancelIdle = () => window.cancelIdleCallback?.(id);
    } else {
      const id = window.setTimeout(run, 50);
      cancelIdle = () => window.clearTimeout(id);
    }
  }

  captureWhenIdle();
  return () => {
    cancelIdle?.();
    unsubscribe?.();
  };
}

function blit(canvas: HTMLCanvasElement, source: CanvasImageSource, width: number, height: number) {
  try {
    const context = canvas.getContext('2d', { alpha: false });
    if (!context) return false;
    canvas.width = width;
    canvas.height = height;
    context.drawImage(source, 0, 0);
    return true;
  } catch {
    return false;
  }
}

export const PdfPage = memo(function PdfPage(props: PageProps) {
  const { doc, docInstance, documentId, geometry, number, scale, rotation, active, isVisible, paneScrollKey, t,
    dpr, getRenderPriority, suppressMarkupAnnotations, figureColors } = props;
  const { width, height } = rotateDimensions(geometry, rotation);
  const effectiveRotation = normalizeRotation(geometry.rotation + rotation);
  return (
    <div
      className="pdf-page"
      data-page-number={number}
      aria-label={t('viewer.pageAria', { page: number })}
      style={{
        width: width * scale,
        height: height * scale,
        '--page-w': `${width}px`,
        '--page-h': `${height}px`,
      } as CSSProperties}
      onPointerDownCapture={() => clearPaneScrolling(paneScrollKey)}
    >
      {active && <RenderedPage doc={doc} docInstance={docInstance} number={number} scale={scale} rotation={rotation}
        dpr={dpr} isVisible={isVisible} paneScrollKey={paneScrollKey} direction={props.direction} getRenderPriority={getRenderPriority}
        suppressMarkupAnnotations={suppressMarkupAnnotations} t={t} pageRotation={effectiveRotation}
        figureColors={figureColors} />}
      {isVisible && <VisiblePageLayers {...props} />}
      {active && <>
        <AnnotationLayer documentId={documentId} pageNumber={number} rotation={effectiveRotation} />
        <GlossLayer documentId={documentId} pageNumber={number} rotation={effectiveRotation}
          doc={doc} docInstance={docInstance} windowId={paneScrollKey} isVisible={isVisible}
          fading={Boolean(props.fadingGloss)} />
        <BookmarkRibbon documentId={documentId} pageNumber={number} />
      </>}
      {props.resumeMarkerY !== undefined && <div className="resume-marker" aria-hidden="true" key={props.resumeMarkerKey}
        style={{ top: `${props.resumeMarkerY * 100}%` }} />}
      {props.pulseRect && <div className="paragraph-pulse" aria-hidden="true" key={props.pulseSequence}
        style={rectStyle(denormalizeRect(props.pulseRect, effectiveRotation))} />}
    </div>
  );
});

const RenderedPage = memo(function RenderedPage({
  doc, docInstance, number, scale, rotation, dpr, suppressMarkupAnnotations = false, isVisible, paneScrollKey,
  getRenderPriority, direction, t, pageRotation, figureColors = 'off',
}: CanvasProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  const canvases = useRef<CanvasStage | null>(null);
  const visibleRef = useRef(isVisible);
  visibleRef.current = isVisible;
  const renderWhenVisible = useRef<(() => void) | null>(null);
  const scaleKey = scale.toFixed(3);
  const key = useMemo<PageRenderKey>(() => ({
    docInstance, pageNumber: number, scaleKey, rotation, dpr, suppressMarkupAnnotations,
  }), [docInstance, number, scaleKey, rotation, dpr, suppressMarkupAnnotations]);
  const [failed, setFailed] = useState(false);
  // Phase 15: false until the first pixels of this page reach a canvas (a render, a cached or a fallback bitmap).
  const hasCachedPaint = () => pageRenderCache.hasBitmap(key)
    || (supportsBitmapCache() && pageRenderCache.hasFallbackBitmap(key));
  const identity = `${docInstance}:${number}:${rotation}`;
  const [paint, setPaint] = useState(() => ({ identity, painted: hasCachedPaint() }));
  let painted = paint.painted;
  if (paint.identity !== identity) {
    painted = hasCachedPaint();
    setPaint({ identity, painted });
  }
  const paintedRef = useRef(painted);
  // Phase 15: tells the figure color layer that the page canvas has new pixels, without rendering this component.
  const paintSignal = useMemo(() => new EventTarget(), []);
  const currentCanvas = useCallback(() => canvases.current?.front, []);
  const markPainted = () => {
    paintSignal.dispatchEvent(new Event(PAINT_EVENT));
    if (paintedRef.current) return;
    paintedRef.current = true;
    setPaint({ identity, painted: true });
  };
  useLayoutEffect(() => {
    const stage = stageRef.current!;
    const previous = canvases.current ??= {
      front: document.createElement('canvas'), back: document.createElement('canvas'),
    };
    if (!previous.front.parentNode) {
      previous.front.className = 'pdf-canvas';
      previous.back.className = 'pdf-canvas-preview';
      previous.back.hidden = true;
      clearCanvas(previous.front);
      clearCanvas(previous.back);
      // Before any React-rendered overlay in the stage (the figure color layer sits above the page canvas).
      stage.prepend(previous.front, previous.back);
    }
    const drawnKey = previous.drawnKey;
    if (drawnKey?.scaleKey === scaleKey && drawnKey.dpr === dpr
      && drawnKey.suppressMarkupAnnotations === suppressMarkupAnnotations) return;

    let live = true;
    let timer: number | undefined;
    let scheduled: ReturnType<typeof pdfRenderScheduler.schedule> | undefined;
    let renderingCanvas: HTMLCanvasElement | undefined;
    let unsubscribe: (() => void) | undefined;
    let cancelCapture: (() => void) | undefined;
    setFailed(false);

    if (previous.drawnKey && previous.drawnKey.suppressMarkupAnnotations !== suppressMarkupAnnotations) {
      clearCanvas(previous.front);
      previous.drawnKey = undefined;
    }

    function show(canvas: HTMLCanvasElement, preview = false) {
      if (canvas !== previous.front) {
        const oldFront = previous.front;
        oldFront.className = 'pdf-canvas-preview';
        oldFront.hidden = true;
        clearCanvas(oldFront);
        canvas.className = 'pdf-canvas';
        canvas.hidden = false;
        stage.prepend(canvas);
        previous.front = canvas;
        previous.back = oldFront;
      }
      stage.toggleAttribute('data-preview', preview);
      previous.drawnKey = preview ? { suppressMarkupAnnotations, preview: true } : key;
      markPainted();
    }

    function drawCached(cached: ReturnType<typeof pageRenderCache.getBitmap>) {
      if (!cached) return false;
      const canvas = previous.drawnKey ? previous.back : previous.front;
      if (!blit(canvas, cached.bitmap, cached.width, cached.height)) {
        clearCanvas(canvas);
        return false;
      }
      show(canvas);
      traceReading('blit', number);
      return true;
    }
    const hadDrawnCanvas = Boolean(previous.drawnKey);

    async function captureBitmap(canvas: HTMLCanvasElement) {
      if (!live) return;
      const { width, height } = canvas;
      try {
        const image = await pageRenderCache.work.copy(canvas);
        if (!image) return;
        if (live && previous.drawnKey === key) {
          pageRenderCache.setBitmap(key, image, width, height);
        } else {
          image.close?.();
        }
      } catch {
        // The completed canvas remains usable if the browser cannot make a copy.
      }
    }

    async function renderPage(signal: AbortSignal) {
      traceReading('start', number);
      const page = await doc.getPage(number);
      signal.throwIfAborted();
      traceReading('page-ready', number);
      const viewport = page.getViewport({ scale, rotation: normalizeRotation(page.rotate + rotation) });
      const canvas = renderingCanvas = previous.drawnKey ? previous.back : previous.front;
      const preview = !previous.drawnKey && dpr >= 1.75 && isPaneScrolling(paneScrollKey)
        && direction?.needsPreview();
      const started = performance.now();
      traceReading(preview ? 'draft' : previous.drawnKey?.preview ? 'upgrade' : 'full', number, preview ? 1 : dpr);
      const task = renderBitmap(page, canvas, viewport, preview ? 1 : dpr, suppressMarkupAnnotations);
      if ('__readingTrace' in globalThis && !task.onContinue) {
        task.onContinue = (resume: () => void) => {
          traceReading('continue', number, Number(task.isWorkerRendering));
          resume();
        };
      }
      const cancel = () => task.cancel();
      signal.addEventListener('abort', cancel, { once: true });
      try {
        await task.promise;
        signal.throwIfAborted();
        traceReading('raster-done', number);
        renderingCanvas = undefined;
        show(canvas, preview);
        if (preview) {
          traceReading('preview', number);
          // A transient preview never enters the full-resolution bitmap cache.
          // Keep it on the front canvas until the visible replacement succeeds.
          renderWhenIdle();
          return;
        }
        if (isPaneScrolling(paneScrollKey)) direction?.recordRender(performance.now() - started);
        traceReading('finish', number);
        if (supportsBitmapCache()) cancelCapture = deferBitmapCapture(() => { void captureBitmap(canvas); });
      } finally {
        signal.removeEventListener('abort', cancel);
      }
    }

    function startRender() {
      traceReading('queue', number);
      scheduled = pdfRenderScheduler.schedule({ tracePage: number, getPriority: () => getRenderPriority(number), run: renderPage });
      void scheduled.promise.catch((error: unknown) => {
        traceReading(isCancelled(error) ? 'cancel' : 'error', number);
        if (!live) return;
        if (renderingCanvas) clearCanvas(renderingCanvas);
        if (!isCancelled(error) && !previous.drawnKey?.preview) setFailed(true);
      });
    }
    function renderWhenIdle() {
      if (isPaneScrolling(paneScrollKey) || isPaneZooming(paneScrollKey) || isPaneJumping(paneScrollKey)) {
        unsubscribe ??= subscribeScrollActivity(renderWhenIdle);
        return;
      }
      unsubscribe?.();
      unsubscribe = undefined;
      if (drawCached(pageRenderCache.getBitmap(key))) return;
      if ((hadDrawnCanvas || previous.drawnKey?.preview) && !visibleRef.current) {
        renderWhenVisible.current = prepareRender;
      } else startRender();
    }

    function prepareRender() {
      const cached = pageRenderCache.getBitmap(key);
      if (drawCached(cached)) return;
      if (hadDrawnCanvas && !visibleRef.current) {
        renderWhenVisible.current = prepareRender;
        return;
      }
      if (!previous.drawnKey && supportsBitmapCache()) {
        const fallback = pageRenderCache.findFallbackBitmap(docInstance, number, rotation, suppressMarkupAnnotations);
        if (fallback && fallback !== cached) {
          if (blit(previous.front, fallback.bitmap, fallback.width, fallback.height)) {
            previous.drawnKey = { suppressMarkupAnnotations };
            markPainted();
          } else {
            clearCanvas(previous.front);
          }
        }
      }
      // The observer already limits new mounts to the viewport and its preload margin.
      // During a glide, paint missing pages but defer replacing a usable preview.
      if (isPaneZooming(paneScrollKey) || isPaneJumping(paneScrollKey)
        || (isPaneScrolling(paneScrollKey) && previous.drawnKey)) {
        renderWhenIdle();
      } else if (hadDrawnCanvas && drawnKey?.scaleKey !== undefined && drawnKey.scaleKey !== scaleKey) {
        timer = window.setTimeout(renderWhenIdle, BUTTON_ZOOM_RENDER_DELAY);
      } else {
        startRender();
      }
    }
    prepareRender();
    if (!previous.drawnKey) {
      paintedRef.current = false;
      if (painted) setPaint({ identity, painted: false });
    }

    return () => {
      live = false;
      renderWhenVisible.current = null;
      unsubscribe?.();
      window.clearTimeout(timer);
      scheduled?.cancel();
      cancelCapture?.();
      if (renderingCanvas) clearCanvas(renderingCanvas);
    };
  }, [doc, docInstance, number, scale, rotation, dpr, suppressMarkupAnnotations, paneScrollKey, key,
    scaleKey, getRenderPriority, direction]);

  useLayoutEffect(() => {
    if (!isVisible) return;
    const resume = renderWhenVisible.current;
    renderWhenVisible.current = null;
    resume?.();
  }, [isVisible]);

  useLayoutEffect(() => () => {
    const previous = canvases.current!;
    previous.drawnKey = undefined;
    clearCanvas(previous.front);
    clearCanvas(previous.back);
    paintedRef.current = false;
  }, [doc, docInstance, number, rotation]);

  return (
    <>
      <div className="pdf-canvas-stage" ref={stageRef} aria-hidden="true" data-painted={painted || undefined}>
        {figureColors !== 'off' && <FigureColorLayer doc={doc} docInstance={docInstance} number={number}
          rotation={pageRotation} mode={figureColors} signal={paintSignal} source={currentCanvas} />}
      </div>
      <Presence key={identity} show={!painted && !failed}>
        <PageSkeleton doc={doc} docInstance={docInstance} number={number} rotation={pageRotation} />
      </Presence>
      {failed && <div className="page-error" role="status">
        <TornPage />
        {t('error.pageRenderFailed', { page: number })}
      </div>}
    </>
  );
});

function VisiblePageLayers(props: PageProps) {
  const { paneScrollKey, activeMatch, doc, docInstance, number, geometry, rotation } = props;
  const [admitted, setAdmitted] = useState(() => Boolean(activeMatch) || !isPaneScrolling(paneScrollKey));
  useLayoutEffect(() => {
    if (admitted) return;
    if (activeMatch || !isPaneScrolling(paneScrollKey)) {
      setAdmitted(true);
      return;
    }
    const unsubscribe = subscribeScrollActivity(() => {
      if (isPaneScrolling(paneScrollKey)) return;
      unsubscribe();
      setAdmitted(true);
    });
    return unsubscribe;
  }, [admitted, activeMatch, paneScrollKey]);

  if (!admitted && !activeMatch) return null;
  return <>
    <PageTextLayer {...props} />
    <LinkLayer doc={doc} docInstance={docInstance} pageNumber={number}
      rotation={normalizeRotation(geometry.rotation + rotation)} windowId={paneScrollKey} />
  </>;
}

function setTextLayerDimensions(text: HTMLDivElement, viewport: ReturnType<PDFPageProxy['getViewport']>) {
  text.style.setProperty('--scale-factor', String(viewport.scale));
  text.style.setProperty('--user-unit', String(viewport.userUnit));
  // TextLayer is sized in unrotated CSS coordinates; CSS rotation maps the bounds.
  const sideways = viewport.rotation % 180 !== 0;
  text.style.width = `${sideways ? viewport.height : viewport.width}px`;
  text.style.height = `${sideways ? viewport.width : viewport.height}px`;
}

function PageTextLayer({
  doc, docInstance, documentId, number, scale, rotation, paneScrollKey, matches = noMatches, activeMatch, onMatchReady, textReferences,
}: PageProps) {
  const { subscribe, getSnapshot } = useAnnotationActions();
  const activeTool = useSyncExternalStore(subscribe, () => getSnapshot().activeTool);
  const textRef = useRef<HTMLDivElement>(null);
  const scaleRef = useRef(scale);
  scaleRef.current = scale;
  const layerRef = useRef<{
    layer: TextLayer; page: PDFPageProxy; viewport: ReturnType<PDFPageProxy['getViewport']>; ready: boolean;
  } | null>(null);
  const [readyLayer, setReadyLayer] = useState<TextLayer | null>(null);

  useLayoutEffect(() => {
    const text = textRef.current!;
    let live = true;
    let layer: TextLayer | undefined;
    let unregisterTextLayer: (() => void) | undefined;
    setReadyLayer(null);

    void doc.getPage(number).then(async (page) => {
      if (!live) return;
      const builtScale = scaleRef.current;
      const viewport = page.getViewport({ scale: builtScale, rotation: normalizeRotation(page.rotate + rotation) });
      // PDF.js alternates measureText with span insertion. Keep those writes off the live
      // document so each measurement doesn't force style recalculation for the reader.
      const staging = document.createElement('div');
      // Match PDF.js's measurement canvas, including lang="" for untagged PDFs.
      // Otherwise the UI locale can change the fallback font and shift selection boundaries.
      let language: string | null = null;
      const textContentSource = page.streamTextContent(TEXT_OPTIONS).pipeThrough(
        new TransformStream<{ lang: string | null }>({
          transform(chunk, controller) {
            language ??= chunk.lang;
            controller.enqueue(chunk);
          },
        }),
      );
      layer = new TextLayer({ container: staging, viewport, textContentSource });
      setTextLayerDimensions(text, viewport);
      const current = { layer, page, viewport, ready: false };
      layerRef.current = current;
      await layer.render();
      if (!live) return;
      if (builtScale !== current.viewport.scale) layer.update?.({ viewport: current.viewport });
      text.lang = language ?? '';
      text.style.setProperty('--min-font-size', staging.style.getPropertyValue('--min-font-size'));
      text.dataset.mainRotation = String(current.viewport.rotation);
      // Move, don't clone: search and reference hit testing use TextLayer.textDivs.
      const fragment = document.createDocumentFragment();
      while (staging.firstChild) fragment.append(staging.firstChild);
      text.replaceChildren(fragment);
      current.ready = true;
      const end = document.createElement('div');
      end.className = 'end-of-content';
      text.append(end);
      unregisterTextLayer = registerTextLayer(text, end, {
        doc, docInstance, documentId, page: number, paneId: paneScrollKey, canSelect: () => getSnapshot().activeTool === 'select',
      });
      setReadyLayer(layer);
    }).catch(() => {
      // A malformed text stream should leave the bitmap readable.
      if (live) text.replaceChildren();
    });

    return () => {
      live = false;
      layer?.cancel();
      unregisterTextLayer?.();
      layerRef.current = null;
      text.replaceChildren();
      text.removeAttribute('data-main-rotation');
    };
  }, [doc, number, rotation]);

  useLayoutEffect(() => {
    const applyScale = () => {
      const current = layerRef.current;
      if (!current || current.viewport.scale === scale) return;
      const viewport = current.page.getViewport({ scale, rotation: normalizeRotation(current.page.rotate + rotation) });
      setTextLayerDimensions(textRef.current!, viewport);
      if (current.ready) current.layer.update?.({ viewport });
      current.viewport = viewport;
    };
    if (!isPaneZooming(paneScrollKey)) {
      applyScale();
      return;
    }
    const unsubscribe = subscribeScrollActivity(() => {
      if (isPaneZooming(paneScrollKey)) return;
      unsubscribe();
      applyScale();
    });
    return unsubscribe;
  }, [scale, rotation, paneScrollKey]);

  // A document's first non-touch pointer movement enables references on each ready text layer.
  useEffect(() => {
    const page = textRef.current?.closest<HTMLElement>('.pdf-page');
    if (!textReferences || activeTool !== 'select' || !page || !(doc.numPages > 0)) return;
    const controller = new AbortController();
    let dispose: (() => void) | undefined;
    const start = () => {
      if (!readyLayer) return;
      void import('./textReferences').then(({ attachTextReferences }) => {
        if (controller.signal.aborted) return;
        return attachTextReferences({
          doc, docInstance, pageNumber: number, windowId: paneScrollKey, page, signal: controller.signal,
          textDivs: readyLayer.textDivs,
        });
      }).then((cleanup) => {
        if (controller.signal.aborted) cleanup?.();
        else dispose = cleanup;
      }, () => undefined);
    };
    const onMove = (event: PointerEvent) => {
      if (event.pointerType === 'touch' || getSnapshot().activeTool !== 'select') return;
      page.removeEventListener('pointermove', onMove);
      markPointerActivatedDoc(docInstance);
      start();
    };
    if (pointerActivatedDocs.has(docInstance)) start();
    else page.addEventListener('pointermove', onMove, { passive: true });
    return () => {
      controller.abort();
      page.removeEventListener('pointermove', onMove);
      dispose?.();
    };
  }, [readyLayer, textReferences, activeTool, doc, docInstance, number, paneScrollKey, getSnapshot]);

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
