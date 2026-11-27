const textLayers = new Map<HTMLElement, HTMLElement>();
let removeGlobalListeners: (() => void) | undefined;

const EDGE_THRESHOLD = 36;

function isPanning(element: Element) {
  return Boolean(element.closest('.reader-scroll[data-pan]'));
}

function resetLayer(end: HTMLElement, layer: HTMLElement) {
  if (layer.isConnected && (end.parentNode !== layer || end.nextSibling)) layer.append(end);
  end.style.width = '';
  end.style.height = '';
  end.style.userSelect = '';
  layer.classList.remove('selecting');
}

function skipAnchorRepositioning(textLayer: HTMLElement) {
  const { userAgent, userAgentData } = navigator as Navigator & {
    userAgentData?: { brands: { brand: string; version: string }[] };
  };
  if (/\bFirefox\//.test(userAgent)
    || getComputedStyle(textLayer).getPropertyValue('-moz-user-select') === 'none') return true;
  const chromium = userAgentData
    ? userAgentData.brands.find(({ brand }) => brand === 'Chromium')?.version
    : /\bChrome\/(\d+)/.exec(userAgent)?.[1];
  return Number.parseInt(chromium ?? '', 10) >= 148;
}

function anchorElement(range: Range, modifyStart: boolean) {
  const node = modifyStart ? range.startContainer : range.endContainer;
  let anchor: Node | null = node instanceof Element ? node : node.parentElement;
  if (anchor instanceof Element && anchor.matches('.highlight, .pdf-match')) anchor = anchor.parentElement;

  // An end offset of zero belongs to the previous text run.
  if (anchor && !modifyStart && range.endOffset === 0) {
    const layer = anchor instanceof Element ? anchor.closest('.textLayer') : null;
    if (!layer) return null;
    do {
      while (anchor && anchor !== layer && !anchor.previousSibling) anchor = anchor.parentNode;
      if (!anchor || anchor === layer) return null;
      anchor = anchor.previousSibling;
    } while (anchor && !anchor.hasChildNodes());
  }
  return anchor instanceof Element ? anchor : anchor?.parentElement;
}

function bindGlobalListeners() {
  const controller = new AbortController();
  const options = { signal: controller.signal };
  let isPointerDown = false;
  let dragReader: HTMLElement | null = null;
  let pointerY = 0;
  let frame: number | undefined;
  let prevRange: Range | undefined;
  let skipRepositioning: boolean | undefined;

  function stopScroll() {
    if (frame !== undefined) cancelAnimationFrame(frame);
    frame = undefined;
  }

  function autoScroll() {
    frame = undefined;
    if (!isPointerDown || !dragReader?.isConnected || isPanning(dragReader)) return;
    const { top, bottom } = dragReader.getBoundingClientRect();
    const topDistance = pointerY - top;
    const bottomDistance = bottom - pointerY;
    const distance = Math.min(topDistance, bottomDistance);
    if (bottom <= top || distance >= EDGE_THRESHOLD) return;

    const speed = 4 + 14 * (1 - Math.max(0, distance) / EDGE_THRESHOLD);
    const before = dragReader.scrollTop;
    dragReader.scrollTop += topDistance < bottomDistance ? -speed : speed;
    if (dragReader.scrollTop !== before) frame = requestAnimationFrame(autoScroll);
  }

  function finishDrag() {
    isPointerDown = false;
    dragReader = null;
    stopScroll();
    prevRange = undefined;
    textLayers.forEach(resetLayer);
  }

  document.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    isPointerDown = true;
    dragReader = null;
    stopScroll();
    if (event.pointerType === 'touch' || !(event.target instanceof Element)) return;
    const layer = event.target.closest<HTMLElement>('.textLayer');
    if (layer && textLayers.has(layer) && !isPanning(layer)) dragReader = layer.closest('.reader-scroll');
  }, options);
  document.addEventListener('pointermove', (event) => {
    if (!isPointerDown || !dragReader || isPanning(dragReader) || event.pointerType === 'touch') return;
    pointerY = event.clientY;
    frame ??= requestAnimationFrame(autoScroll);
  }, options);
  document.addEventListener('pointerup', finishDrag, options);
  document.addEventListener('pointercancel', finishDrag, options);
  window.addEventListener('blur', finishDrag, options);
  document.addEventListener('keyup', () => {
    if (!isPointerDown) textLayers.forEach(resetLayer);
  }, options);

  document.addEventListener('selectionchange', () => {
    const selection = document.getSelection();
    if (!selection?.rangeCount) {
      prevRange = undefined;
      textLayers.forEach(resetLayer);
      return;
    }

    const activeLayers = new Set<HTMLElement>();
    for (let index = 0; index < selection.rangeCount; index++) {
      const range = selection.getRangeAt(index);
      if (range.collapsed && !isPointerDown) continue;
      for (const layer of textLayers.keys()) {
        if (!layer.isConnected || isPanning(layer) || activeLayers.has(layer)) continue;
        if (range.intersectsNode?.(layer)) activeLayers.add(layer);
      }
    }
    for (const [layer, end] of textLayers) {
      if (activeLayers.has(layer)) layer.classList.add('selecting');
      else resetLayer(end, layer);
    }

    const firstActive = activeLayers.values().next().value;
    if (!firstActive) {
      prevRange = undefined;
      return;
    }
    skipRepositioning ??= skipAnchorRepositioning(firstActive);
    if (skipRepositioning) return;

    const range = selection.getRangeAt(0);
    let modifyStart = false;
    if (prevRange) {
      try {
        modifyStart = range.compareBoundaryPoints(Range.END_TO_END, prevRange) === 0
          || range.compareBoundaryPoints(Range.START_TO_END, prevRange) === 0;
      } catch {
        // Virtualized pages can leave the previous range in a different tree.
      }
    }
    const anchor = anchorElement(range, modifyStart);
    const parent = anchor?.parentElement;
    const layer = parent?.closest<HTMLElement>('.textLayer');
    const end = layer && activeLayers.has(layer) ? textLayers.get(layer) : undefined;
    if (anchor && parent && layer && end && anchor !== end && !end.contains(parent)) {
      end.style.width = layer.style.width;
      end.style.height = layer.style.height;
      end.style.userSelect = 'text';
      const position = modifyStart ? anchor : anchor.nextSibling;
      if (position !== end && (end.parentNode !== parent || end.nextSibling !== position)) {
        parent.insertBefore(end, position);
      }
    }
    prevRange = range.cloneRange();
  }, options);

  return () => {
    stopScroll();
    controller.abort();
  };
}

export function registerTextLayer(textLayer: HTMLElement, endOfContent: HTMLElement): () => void {
  function mouseDown(event: MouseEvent) {
    if (event.button === 0 && !isPanning(textLayer)) textLayer.classList.add('selecting');
  }
  textLayers.set(textLayer, endOfContent);
  textLayer.addEventListener('mousedown', mouseDown);
  removeGlobalListeners ??= bindGlobalListeners();

  return () => {
    textLayer.removeEventListener('mousedown', mouseDown);
    resetLayer(endOfContent, textLayer);
    textLayers.delete(textLayer);
    if (textLayers.size === 0) {
      removeGlobalListeners?.();
      removeGlobalListeners = undefined;
    }
  };
}
