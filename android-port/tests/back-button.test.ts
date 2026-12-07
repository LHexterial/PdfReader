import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installBackButtonHandler } from '../src/bridge/backButton';

const { addListener, exitApp, remove } = vi.hoisted(() => ({
  addListener: vi.fn(),
  exitApp: vi.fn(),
  remove: vi.fn(),
}));

vi.mock('@capacitor/app', () => ({ App: { addListener, exitApp } }));

const drawerMarkup = '<nav class="mobile-bottom-bar"><button aria-expanded="true">Outline</button></nav>';
const getToast = () => document.querySelector('.lexipdf-android-exit-toast');

function stubViewportWidth(width: number): void {
  vi.stubGlobal('matchMedia', (query: string) => {
    const maxWidth = /^\(max-width: (\d+)px\)$/.exec(query)?.[1];
    return { matches: width <= Number(maxWidth) };
  });
}

let back: () => void;
let stop: () => Promise<void>;
let escape: ReturnType<typeof vi.fn>;

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
  vi.clearAllMocks();
  addListener.mockImplementation(async (_event: string, listener: () => void) => {
    back = listener;
    return { remove };
  });
  exitApp.mockResolvedValue(undefined);
  stop = await installBackButtonHandler();
  expect(addListener).toHaveBeenCalledExactlyOnceWith('backButton', expect.any(Function));

  escape = vi.fn();
  document.addEventListener('keydown', escape);
  document.documentElement.lang = 'en';
});

afterEach(async () => {
  await stop();
  document.removeEventListener('keydown', escape);
  document.body.replaceChildren();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('Android backButton', () => {
  it('sends cancel only to the last visible open dialog before Escape, drawer, or exit', () => {
    document.body.innerHTML = `
      <dialog open id="first"></dialog>
      <dialog open id="last"><button data-dialog-close>Close</button></dialog>
      <section style="display: none"><dialog open id="hidden"></dialog></section>
      <div class="selection-popover"></div>
      ${drawerMarkup}`;
    const first = vi.fn();
    const last = vi.fn((event: Event) => event.preventDefault());
    const hidden = vi.fn();
    const fallback = vi.fn();
    const drawer = vi.fn();
    document.querySelector('#first')!.addEventListener('cancel', first);
    document.querySelector('#last')!.addEventListener('cancel', last);
    document.querySelector('#hidden')!.addEventListener('cancel', hidden);
    document.querySelector('[data-dialog-close]')!.addEventListener('click', fallback);
    document.querySelector('.mobile-bottom-bar button')!.addEventListener('click', drawer);

    back();

    expect(last).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ type: 'cancel', cancelable: true }));
    for (const handler of [first, hidden, fallback, escape, drawer, exitApp]) {
      expect(handler).not.toHaveBeenCalled();
    }
    expect(getToast()).toBeNull();
  });

  it('clicks the close control if a dialog remains open after an unhandled cancel', () => {
    document.body.innerHTML = '<dialog open><button aria-label="Close settings"></button></dialog>';
    const fallback = vi.fn();
    document.querySelector('button')!.addEventListener('click', fallback);
    back();
    expect(fallback).toHaveBeenCalledOnce();
    expect(escape).not.toHaveBeenCalled();
    expect(exitApp).not.toHaveBeenCalled();
  });

  it('cancels the Phase 12 AmbienceSettingsPanel dialog before any other layer', () => {
    document.body.innerHTML = `
      <dialog open class="password-dialog ambience-dialog"><button aria-label="Close">X</button></dialog>
      <div class="bookmark-ribbon-popover"></div>
      ${drawerMarkup}`;
    const cancel = vi.fn((event: Event) => event.preventDefault());
    document.querySelector('.ambience-dialog')!.addEventListener('cancel', cancel);
    back();
    expect(cancel).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ type: 'cancel', cancelable: true }));
    expect(escape).not.toHaveBeenCalled();
    expect(exitApp).not.toHaveBeenCalled();
  });

  it.each([
    '<div class="selection-popover"></div>',
    '<div class="annotation-popover"></div>',
    '<div class="bookmark-ribbon-popover"></div>',
    '<div class="popover-panel"></div>',
    '<form class="focus-search-bar"></form>',
    '<div class="tool-mode-banner"></div>',
    '<div class="window-chord-hint" role="status"></div>',
    '<main class="app-shell" data-immersive="true"></main>',
  ])('dispatches a bubbling Escape to document listeners for %s before the drawer', (layer) => {
    document.body.innerHTML = `<input>${layer}${drawerMarkup}`;
    const focused = document.querySelector('input')!;
    focused.focus();
    const drawer = vi.fn();
    document.querySelector('.mobile-bottom-bar button')!.addEventListener('click', drawer);

    back();

    expect(escape).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      key: 'Escape',
      bubbles: true,
      cancelable: true,
      target: focused,
    }));
    expect(drawer).not.toHaveBeenCalled();
    expect(exitApp).not.toHaveBeenCalled();
    expect(getToast()).toBeNull();
  });

  it('dispatches Escape to the body when no control has focus', () => {
    document.body.innerHTML = '<main class="app-shell" data-immersive="true"></main>';
    back();
    expect(escape).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ target: document.body }));
  });

  it('clicks an expanded mobile drawer button after ignoring hidden overlays', () => {
    document.body.innerHTML = `<div class="popover-panel" hidden></div>${drawerMarkup}`;
    const drawer = document.querySelector('.mobile-bottom-bar button')!;
    const click = vi.fn(() => drawer.setAttribute('aria-expanded', 'false'));
    drawer.addEventListener('click', click);

    back();

    expect(click).toHaveBeenCalledOnce();
    expect(drawer.getAttribute('aria-expanded')).toBe('false');
    expect(escape).not.toHaveBeenCalled();
    expect(exitApp).not.toHaveBeenCalled();
    expect(getToast()).toBeNull();
  });

  it('skips the initial PDF prerender warmup overlay on back press before exiting', () => {
    document.body.innerHTML = `
      <main class="reader-scroll">
        <div class="viewer-warmup-overlay" role="status">
          <div class="viewer-warmup-panel">
            <button type="button" class="button secondary">Skip</button>
          </div>
        </div>
      </main>`;
    const skip = vi.fn();
    document.querySelector('.viewer-warmup-overlay button')!.addEventListener('click', skip);
    back();
    expect(skip).toHaveBeenCalledOnce();
    expect(escape).not.toHaveBeenCalled();
    expect(exitApp).not.toHaveBeenCalled();
    expect(getToast()).toBeNull();
  });

  it('skips warmup in the active split pane first', () => {
    document.body.innerHTML = `
      <main class="reader-scroll">
        <div class="viewer-warmup-overlay"><button id="inactive-skip">Skip</button></div>
      </main>
      <main class="reader-scroll" data-active-window="true">
        <div class="viewer-warmup-overlay">
          <button disabled>Skip</button>
          <button hidden>Skip</button>
          <button id="active-skip">Skip</button>
        </div>
      </main>`;
    const activeSkip = vi.fn();
    const inactiveSkip = vi.fn();
    document.querySelector('#active-skip')!.addEventListener('click', activeSkip);
    document.querySelector('#inactive-skip')!.addEventListener('click', inactiveSkip);

    back();

    expect(activeSkip).toHaveBeenCalledOnce();
    expect(inactiveSkip).not.toHaveBeenCalled();
    expect(exitApp).not.toHaveBeenCalled();
    expect(getToast()).toBeNull();
  });

  it('exits focus mode via its restore button when no overlay or focus search is open', () => {
    document.body.innerHTML = `
      <main class="app-shell" data-focus-mode="true">
        <nav class="document-tabs"><button class="focus-restore-btn">Exit focus mode</button></nav>
      </main>`;
    const exitFocus = vi.fn();
    document.querySelector('.focus-restore-btn')!.addEventListener('click', exitFocus);
    back();
    expect(exitFocus).toHaveBeenCalledOnce();
    expect(escape).not.toHaveBeenCalled();
    expect(exitApp).not.toHaveBeenCalled();
    expect(getToast()).toBeNull();
  });

  it('prefers the narrow drawer close control over the bottom bar when both are present', () => {
    document.body.innerHTML = `
      <main class="app-shell" data-mobile-reader="true">
        <div class="workspace" data-right="true">
          <aside id="reader-inspector"><button class="narrow-panel-close">Close</button></aside>
        </div>
        ${drawerMarkup}
      </main>`;
    const close = vi.fn();
    const bottom = vi.fn();
    document.querySelector('.narrow-panel-close')!.addEventListener('click', close);
    document.querySelector('.mobile-bottom-bar button')!.addEventListener('click', bottom);
    back();
    expect(close).toHaveBeenCalledOnce();
    expect(bottom).not.toHaveBeenCalled();
    expect(getToast()).toBeNull();
  });

  it('uses the workspace close control when the mobile bottom bar is unavailable', () => {
    document.body.innerHTML = `
      <main class="app-shell" data-mobile-reader="true">
        <div class="workspace" data-right="true">
          <aside id="reader-inspector"><button class="narrow-panel-close">Close</button></aside>
        </div>
      </main>`;
    const close = vi.fn();
    document.querySelector('button')!.addEventListener('click', close);
    back();
    expect(close).toHaveBeenCalledOnce();
    expect(getToast()).toBeNull();
  });

  it.each([761, 950])('closes an overlay drawer at %ipx without the mobile reader', (width) => {
    stubViewportWidth(width);
    document.body.innerHTML = `
      <main class="app-shell">
        <div class="workspace" data-left="true">
          <aside id="navigation-sidebar"><button class="narrow-panel-close">Close</button></aside>
        </div>
      </main>`;
    const close = vi.fn();
    document.querySelector('.narrow-panel-close')!.addEventListener('click', close);

    back();

    expect(close).toHaveBeenCalledOnce();
    expect(escape).not.toHaveBeenCalled();
    expect(exitApp).not.toHaveBeenCalled();
    expect(getToast()).toBeNull();
  });

  it('closes the overlay inspector at 1200px without the mobile reader', () => {
    stubViewportWidth(1200);
    document.body.innerHTML = `
      <main class="app-shell">
        <div class="workspace" data-right="true" data-inspector-overlay="true">
          <aside id="reader-inspector"><button class="narrow-panel-close">Close</button></aside>
        </div>
      </main>`;
    const close = vi.fn();
    document.querySelector('#reader-inspector button.narrow-panel-close')!.addEventListener('click', close);

    back();

    expect(close).toHaveBeenCalledOnce();
    expect(exitApp).not.toHaveBeenCalled();
    expect(getToast()).toBeNull();
  });

  it('leaves the docked inspector open and shows the exit toast at 1200px', () => {
    stubViewportWidth(1200);
    document.body.innerHTML = `
      <main class="app-shell">
        <div class="workspace" data-right="true">
          <aside id="reader-inspector"><button class="narrow-panel-close">Close</button></aside>
        </div>
      </main>`;
    const close = vi.fn();
    document.querySelector('#reader-inspector button.narrow-panel-close')!.addEventListener('click', close);

    back();

    expect(close).not.toHaveBeenCalled();
    expect(exitApp).not.toHaveBeenCalled();
    expect(getToast()?.textContent).toBe('Press back again to exit LexiPDF');
  });

  it.each([
    ['en-US', 'Press back again to exit LexiPDF'],
    ['zh-CN', '再按一次返回退出 LexiPDF'],
  ])('shows a %s prompt on the first root press and exits on the second within two seconds', (lang, message) => {
    document.documentElement.lang = lang;
    back();
    expect(getToast()?.textContent).toBe(message);
    expect(exitApp).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1999);
    back();
    expect(exitApp).toHaveBeenCalledOnce();
    expect(getToast()).toBeNull();
  });

  it('removes the toast and requires a fresh double press at the two-second deadline', () => {
    back();
    vi.advanceTimersByTime(2000);
    expect(getToast()).toBeNull();
    back();
    expect(exitApp).not.toHaveBeenCalled();
    expect(getToast()).not.toBeNull();
    back();
    expect(exitApp).toHaveBeenCalledOnce();
  });

  it('cancels the pending exit when a higher-priority action handles the next press', () => {
    back();
    document.body.insertAdjacentHTML('beforeend', drawerMarkup);
    back();
    expect(getToast()).toBeNull();
    document.querySelector('.mobile-bottom-bar')!.remove();
    back();
    expect(exitApp).not.toHaveBeenCalled();
    expect(getToast()).not.toBeNull();
  });
});
