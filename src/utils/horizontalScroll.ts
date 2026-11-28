export function observeHorizontalScroll(track: HTMLElement) {
  const updateOverflow = () => {
    const { scrollLeft, scrollWidth, clientWidth } = track;
    track.dataset.overflowLeft = String(scrollLeft > 0.5);
    track.dataset.overflowRight = String(scrollLeft + clientWidth < scrollWidth - 0.5);
  };

  const onWheel = (event: WheelEvent) => {
    if (event.ctrlKey || Math.abs(event.deltaY) <= Math.abs(event.deltaX) || track.scrollWidth <= track.clientWidth) return;
    event.preventDefault();
    track.scrollLeft += event.deltaY;
  };

  updateOverflow();
  track.addEventListener('scroll', updateOverflow, { passive: true });
  track.addEventListener('wheel', onWheel, { passive: false });
  window.addEventListener('resize', updateOverflow);
  const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(updateOverflow);
  observer?.observe(track);
  for (const child of track.children) observer?.observe(child);
  return () => {
    observer?.disconnect();
    window.removeEventListener('resize', updateOverflow);
    track.removeEventListener('scroll', updateOverflow);
    track.removeEventListener('wheel', onWheel);
  };
}
