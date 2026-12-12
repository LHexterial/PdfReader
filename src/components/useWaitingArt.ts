import { useLayoutEffect, useState } from 'react';

/** Measure the minimum from the drawing's first commit, even if its lazy module arrived late. */
export function useWaitingArt(pending: boolean, key: string, ready = true) {
  const [delayed, setDelayed] = useState(false);
  const [shownAt, setShownAt] = useState<number>();
  useLayoutEffect(() => {
    if (!pending) return;
    const timer = window.setTimeout(() => setDelayed(true), 300);
    return () => {
      window.clearTimeout(timer);
      setDelayed(false);
    };
  }, [pending, key]);

  const show = pending && delayed && ready;
  useLayoutEffect(() => {
    if (show && shownAt === undefined) setShownAt(performance.now());
    if (pending || shownAt === undefined) return;
    const remaining = 450 - (performance.now() - shownAt);
    if (remaining <= 0) return setShownAt(undefined);
    const timer = window.setTimeout(() => setShownAt(undefined), remaining);
    return () => window.clearTimeout(timer);
  }, [show, pending, shownAt]);
  return show || shownAt !== undefined;
}
