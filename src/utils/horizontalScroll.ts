export function observeHorizontalScroll(
  track: HTMLElement, wheelTarget: HTMLElement = track, onMeasure?: () => void, contentWidth = () => track.scrollWidth,
) {
  const updateOverflow = () => {
    const { scrollLeft, clientWidth } = track;
    const scrollWidth = contentWidth();
    track.dataset.overflowLeft = String(scrollLeft > 0.5);
    track.dataset.overflowRight = String(scrollLeft + clientWidth < scrollWidth - 0.5);
    onMeasure?.();
  };

  const onWheel = (event: WheelEvent) => {
    const { deltaMode, deltaX, deltaY } = event;
    const { clientWidth, scrollWidth, scrollLeft } = track;
    const maxScrollLeft = scrollWidth - clientWidth;
    if (event.ctrlKey || Math.abs(deltaY) <= Math.abs(deltaX) || maxScrollLeft <= 0.5) return;
    const multiplier = deltaMode === 1 ? 28 : deltaMode === 2 ? Math.max(120, clientWidth * 0.8) : 1;
    event.preventDefault();
    track.scrollLeft = Math.max(0, Math.min(maxScrollLeft, scrollLeft + deltaY * multiplier));
    updateOverflow();
  };

  updateOverflow();
  track.addEventListener('scroll', updateOverflow, { passive: true });
  wheelTarget.addEventListener('wheel', onWheel, { passive: false });
  window.addEventListener('resize', updateOverflow);
  const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(updateOverflow);
  const observeSizes = () => {
    observer?.observe(track);
    if (wheelTarget !== track) observer?.observe(wheelTarget);
    for (const child of track.children) observer?.observe(child);
  };
  observeSizes();
  const childObserver = new MutationObserver(() => {
    observer?.disconnect();
    observeSizes();
    updateOverflow();
  });
  childObserver.observe(track, { childList: true });
  return () => {
    childObserver.disconnect();
    observer?.disconnect();
    window.removeEventListener('resize', updateOverflow);
    track.removeEventListener('scroll', updateOverflow);
    wheelTarget.removeEventListener('wheel', onWheel);
  };
}
