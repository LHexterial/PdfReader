import { prefersReducedMotion, subscribeReducedMotion } from '../../utils/motion';

const TRACKPAD_COOLDOWN_MS = 160;
const GLIDE_TAU_MS = 48;

export function isFirefoxBrowser(userAgent = navigator.userAgent): boolean {
  return /\bFirefox\//i.test(userAgent);
}

export function wheelDeltaToPixels(deltaY: number, deltaMode: number, pageHeight: number): number {
  if (deltaMode === 1) return deltaY * 32;
  if (deltaMode === 2) return deltaY * Math.max(100, pageHeight * 0.85);
  return deltaY;
}

export function createSmoothWheelController(node: HTMLElement, {
  enabled = () => !isFirefoxBrowser() && !prefersReducedMotion(),
  onStep,
}: { enabled?: () => boolean; onStep?: () => void } = {}) {
  let frame: number | undefined;
  let lastTrackpadAt = -Infinity;
  let lastFrameAt = 0;
  let top = 0;
  let targetTop = 0;

  function cancel() {
    if (frame === undefined) return;
    cancelAnimationFrame(frame);
    frame = undefined;
  }

  // Stop a glide as soon as motion becomes reduced, instead of querying the preference on every frame.
  const unsubscribeMotion = subscribeReducedMotion(() => {
    if (!enabled()) cancel();
  });

  function dispose() {
    cancel();
    unsubscribeMotion();
  }

  function step(now: number) {
    // A frame cancelled after it was already queued must not restart the glide.
    if (frame === undefined) return;
    const elapsed = Math.max(0, Math.min(now - lastFrameAt, GLIDE_TAU_MS));
    const alpha = 1 - Math.exp(-elapsed / GLIDE_TAU_MS);
    lastFrameAt = now;
    const maxScroll = Math.max(0, node.scrollHeight - node.clientHeight);
    targetTop = Math.min(targetTop, maxScroll);
    top = Math.min(top, maxScroll);
    top += (targetTop - top) * alpha;
    if (Math.abs(targetTop - top) < 0.5) {
      top = targetTop;
      frame = undefined;
    } else {
      frame = requestAnimationFrame(step);
    }
    node.scrollTop = top;
    onStep?.();
  }

  function handleWheel(event: WheelEvent): boolean {
    // Some browsers use the first deltaMode access to resolve legacy delta units.
    const { deltaMode, deltaY, deltaX } = event;
    const now = performance.now();
    if (deltaMode === 0 && (Math.abs(deltaY) < 40 || !Number.isInteger(deltaY) || deltaX !== 0)) {
      lastTrackpadAt = now;
    }
    if (event.ctrlKey || event.metaKey || event.shiftKey || deltaX !== 0 || deltaY === 0
      || !event.cancelable || event.defaultPrevented || !enabled()
      || now - lastTrackpadAt < TRACKPAD_COOLDOWN_MS) return false;

    const maxScroll = node.scrollHeight - node.clientHeight;
    if (maxScroll <= 0) return false;
    const target = Math.max(0, Math.min(maxScroll, frame === undefined ? node.scrollTop : targetTop));
    const delta = wheelDeltaToPixels(deltaY, deltaMode, node.clientHeight);
    if ((delta > 0 && target >= maxScroll) || (delta < 0 && target <= 0)) return false;

    event.preventDefault();
    targetTop = Math.max(0, Math.min(maxScroll, target + delta));
    if (frame === undefined) {
      top = target;
      lastFrameAt = now;
      frame = requestAnimationFrame(step);
    }
    onStep?.();
    return true;
  }

  return { handleWheel, cancel, dispose, isGliding: () => frame !== undefined };
}
