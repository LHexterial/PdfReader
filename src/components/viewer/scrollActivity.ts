const scrollingPanes = new Map<string, ReturnType<typeof setTimeout>>();
const zoomingPanes = new Map<string, ReturnType<typeof setTimeout>>();
const jumpingPanes = new Map<string, ReturnType<typeof setTimeout>>();
const liveZoomScales = new Map<string, number>();
const scrollListeners = new Set<() => void>();
const splitListeners = new Set<() => void>();
const liveZoomListeners = new Set<() => void>();
let splitResizing = false;

export function markPaneScrolling(paneId: string, idleMs = 100): void {
  const wasScrolling = scrollingPanes.has(paneId);
  clearTimeout(scrollingPanes.get(paneId));
  scrollingPanes.set(paneId, setTimeout(() => clearPaneScrolling(paneId), idleMs));
  if (!wasScrolling) for (const listener of scrollListeners) listener();
}

export function clearPaneScrolling(paneId: string): void {
  clearTimeout(scrollingPanes.get(paneId));
  if (scrollingPanes.delete(paneId)) for (const listener of scrollListeners) listener();
}

export function isPaneScrolling(paneId: string): boolean {
  return scrollingPanes.has(paneId);
}

export function isAnyPaneScrolling(): boolean {
  return scrollingPanes.size > 0;
}

export function markPaneZooming(paneId: string, idleMs = 140): void {
  const wasZooming = zoomingPanes.has(paneId);
  clearTimeout(zoomingPanes.get(paneId));
  zoomingPanes.set(paneId, setTimeout(() => clearPaneZooming(paneId), idleMs));
  if (!wasZooming) for (const listener of scrollListeners) listener();
}

export function clearPaneZooming(paneId: string): void {
  clearTimeout(zoomingPanes.get(paneId));
  if (zoomingPanes.delete(paneId)) for (const listener of scrollListeners) listener();
}

export function isPaneZooming(paneId: string): boolean {
  return zoomingPanes.has(paneId);
}

export function isAnyPaneZooming(): boolean {
  return zoomingPanes.size > 0;
}

/** Marks a pane as running a spatial (fly-to) jump; warmup pauses so pages passed over are not rendered. */
export function markPaneJumping(paneId: string, durationMs: number): void {
  const wasJumping = jumpingPanes.has(paneId);
  clearTimeout(jumpingPanes.get(paneId));
  jumpingPanes.set(paneId, setTimeout(() => clearPaneJumping(paneId), durationMs));
  if (!wasJumping) for (const listener of scrollListeners) listener();
}

export function clearPaneJumping(paneId: string): void {
  clearTimeout(jumpingPanes.get(paneId));
  if (jumpingPanes.delete(paneId)) for (const listener of scrollListeners) listener();
}

export function isPaneJumping(paneId: string): boolean {
  return jumpingPanes.has(paneId);
}

export function isAnyPaneJumping(): boolean {
  return jumpingPanes.size > 0;
}

export function subscribeScrollActivity(listener: () => void): () => void {
  scrollListeners.add(listener);
  return () => { scrollListeners.delete(listener); };
}

export function setSplitResizing(active: boolean): void {
  if (splitResizing === active) return;
  splitResizing = active;
  for (const listener of splitListeners) listener();
}

export function isSplitResizing(): boolean {
  return splitResizing;
}

export function subscribeSplitResizing(listener: () => void): () => void {
  splitListeners.add(listener);
  return () => { splitListeners.delete(listener); };
}

export function setLiveZoomScale(paneId: string, scale: number | undefined): void {
  if (scale === undefined) {
    if (!liveZoomScales.delete(paneId)) return;
  } else {
    if (liveZoomScales.get(paneId) === scale) return;
    liveZoomScales.set(paneId, scale);
  }
  for (const listener of liveZoomListeners) listener();
}

export function getLiveZoomScale(paneId?: string | null): number | undefined {
  return paneId ? liveZoomScales.get(paneId) : undefined;
}

export function subscribeLiveZoom(listener: () => void): () => void {
  liveZoomListeners.add(listener);
  return () => { liveZoomListeners.delete(listener); };
}

export function resetScrollActivity(): void {
  const wasActive = isAnyPaneScrolling() || isAnyPaneZooming() || isAnyPaneJumping();
  const hadLiveZoom = liveZoomScales.size > 0;
  for (const timer of scrollingPanes.values()) clearTimeout(timer);
  for (const timer of zoomingPanes.values()) clearTimeout(timer);
  for (const timer of jumpingPanes.values()) clearTimeout(timer);
  scrollingPanes.clear();
  zoomingPanes.clear();
  jumpingPanes.clear();
  liveZoomScales.clear();
  setSplitResizing(false);
  if (wasActive) for (const listener of scrollListeners) listener();
  if (hadLiveZoom) for (const listener of liveZoomListeners) listener();
}
