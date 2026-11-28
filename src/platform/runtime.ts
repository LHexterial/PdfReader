export type PlatformKind = 'web' | 'capacitor' | 'tauri';

export interface RenderBudget {
  maxDpr: number;
  preloadMarginPx: number;
  maxActivePdfRuntimes: number;
  compactTouchUi: boolean;
}

interface NativeWindow extends Window {
  Capacitor?: { isNativePlatform?: () => boolean };
  __TAURI_INTERNALS__?: unknown;
}

const MOBILE_VIEWPORT = '(max-width: 760px)';
const NARROW_READER_VIEWPORT = '(max-width: 950px)';
const TOUCH_POINTER = '(pointer: coarse)';
const desktopBudget: Readonly<RenderBudget> = {
  maxDpr: 2, preloadMarginPx: 800, maxActivePdfRuntimes: 3, compactTouchUi: false,
};
const touchBudget: Readonly<RenderBudget> = {
  maxDpr: 2, preloadMarginPx: 320, maxActivePdfRuntimes: 1, compactTouchUi: true,
};
const touchHighMemoryBudget: Readonly<RenderBudget> = {
  maxDpr: 2, preloadMarginPx: 320, maxActivePdfRuntimes: 2, compactTouchUi: true,
};

function mediaQuery(query: string) {
  return typeof window === 'undefined' ? undefined : window.matchMedia?.(query);
}

export function getPlatformKind(): PlatformKind {
  if (typeof window === 'undefined') return 'web';
  const runtime = window as NativeWindow;
  if (runtime.Capacitor?.isNativePlatform?.()) return 'capacitor';
  if (runtime.__TAURI_INTERNALS__) return 'tauri';
  return 'web';
}

export function isTouchDevice(): boolean {
  return mediaQuery(TOUCH_POINTER)?.matches ?? false;
}

export function isMobileViewport(): boolean {
  return mediaQuery(MOBILE_VIEWPORT)?.matches ?? (typeof window !== 'undefined' && window.innerWidth <= 760);
}

export function isNarrowReaderViewport(): boolean {
  return mediaQuery(NARROW_READER_VIEWPORT)?.matches ?? (typeof window !== 'undefined' && window.innerWidth <= 950);
}

export function isTouchViewport(): boolean {
  return isTouchDevice() || isMobileViewport();
}

export function isStandalonePwa(): boolean {
  return (mediaQuery('(display-mode: standalone)')?.matches ?? false)
    || (typeof navigator !== 'undefined' && (navigator as Navigator & { standalone?: boolean }).standalone === true);
}

export function getRenderBudget(): Readonly<RenderBudget> {
  if (!isTouchViewport()) return desktopBudget;
  const memory = typeof navigator !== 'undefined'
    ? (navigator as Navigator & { deviceMemory?: number }).deviceMemory
    : undefined;
  return typeof memory === 'number' && memory >= 6 ? touchHighMemoryBudget : touchBudget;
}

export function subscribeRuntimeViewport(onChange: () => void): () => void {
  const queries = [mediaQuery(MOBILE_VIEWPORT), mediaQuery(TOUCH_POINTER)];
  for (const query of queries) query?.addEventListener?.('change', onChange);
  window.addEventListener('resize', onChange);
  return () => {
    for (const query of queries) query?.removeEventListener?.('change', onChange);
    window.removeEventListener('resize', onChange);
  };
}
