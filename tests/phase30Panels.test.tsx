// @vitest-environment jsdom

import 'fake-indexeddb/auto';
import { Suspense, useEffect } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import App from '../src/App';
import { getDatabase, readerStorage } from '../src/core/storage/db';
import { DEFAULT_PREFERENCES } from '../src/store/readerState';
import { setMotionPreference } from '../src/utils/motion';
import { preloadable } from '../src/utils/preloadable';
import { preloadReaderWorkspace, settleReaderStorage } from './readerTestIsolation';

const PAGES = 4;
vi.mock('../src/core/pdf/loadPdf', () => ({
  loadPdf: () => ({
    promise: Promise.resolve({
      numPages: PAGES,
      getOutline: async () => null,
      getPage: async () => ({
        getViewport: () => ({ width: 612, height: 792, rotation: 0, viewBox: [0, 0, 612, 792] }),
        getTextContent: async () => ({ items: [] }),
        getAnnotations: async () => [],
      }),
    }),
    destroy: async () => undefined,
  }),
}));
vi.mock('../src/components/viewer/PdfViewer', () => ({
  PdfViewer: () => <main aria-label="PDF pages" tabIndex={-1} />,
}));

let exits: (() => void)[] = [];
let narrow = false;
const shell = () => document.querySelector<HTMLElement>('.app-shell')!;
const sidebar = () => document.querySelector<HTMLElement>('.left-sidebar');
const inspector = () => document.querySelector<HTMLElement>('.right-inspector');
const phase = (panel: Element | null) => panel?.closest<HTMLElement>('.presence')?.dataset.presence;
const toggleSidebar = () => fireEvent.keyDown(document.body, { key: '\\', ctrlKey: true });
const toggleInspector = () => fireEvent.keyDown(document.body, { key: '|', ctrlKey: true, shiftKey: true });
const finishExits = () => act(async () => { for (const finish of exits.splice(0)) finish(); });

beforeEach(async () => {
  exits = [];
  narrow = false;
  setMotionPreference('full');
  vi.stubGlobal('matchMedia', (media: string) => ({
    matches: narrow && /max-width: 950px/.test(media), media, addEventListener() {}, removeEventListener() {},
  }));
  // The browser reports a running exit for a closing panel; jsdom has no animations.
  Object.defineProperty(Element.prototype, 'getAnimations', {
    configurable: true,
    value(this: Element) {
      if (this.getAttribute('data-presence') !== 'closing' && !this.hasAttribute('data-away')) return [];
      let finish = () => {};
      const finished = new Promise<void>((resolve) => { finish = resolve; });
      exits.push(finish);
      return [{ finished, playState: 'running', effect: { getComputedTiming: () => ({ endTime: 168 }) } }];
    },
  });
  localStorage.clear();
  const db = await getDatabase();
  await Promise.all([db.clear('documents'), db.clear('documentBlobs'), db.clear('settings')]);
  await preloadReaderWorkspace();
});

afterEach(async () => {
  cleanup();
  await settleReaderStorage();
  Reflect.deleteProperty(Element.prototype, 'getAnimations');
  setMotionPreference('system');
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function pick(name: string, byte: number) {
  const file = new File([new Uint8Array([byte])], name, { type: 'application/pdf' });
  Object.defineProperty(file, 'arrayBuffer', { value: async () => new Uint8Array([byte]).buffer });
  fireEvent.change(screen.getByLabelText('Select a PDF'), { target: { files: [file] } });
  await waitFor(() => expect(document.title).toContain(name.replace('.pdf', '')));
}

async function openReader(open = true) {
  await readerStorage.writePreferences({
    ...DEFAULT_PREFERENCES, locale: 'en', leftSidebarOpen: open, rightInspectorOpen: open, leftSidebarWidth: 300, rightInspectorWidth: 340,
  });
  render(<App />);
  await pick('First.pdf', 1);
  await screen.findByRole('main', { name: 'PDF pages' });
  if (open) await waitFor(() => { expect(sidebar()).not.toBeNull(); expect(inspector()).not.toBeNull(); });
}

it.each([['sidebar', sidebar, toggleSidebar], ['inspector', inspector, toggleInspector]] as const)(
  'gives the %s its exit: inert, at its last width, with the desk already moved on', async (_name, panel, toggle) => {
    await openReader();
    const node = panel()!;
    toggle();
    expect(panel()).toBe(node);
    expect(phase(node)).toBe('closing');
    expect(node.closest('[inert]')).not.toBeNull();
    const workspace = node.closest<HTMLElement>('.workspace')!;
    expect(workspace.dataset[_name === 'sidebar' ? 'left' : 'right']).toBe('false');
    expect(shell().style.getPropertyValue('--left-panel')).toBe('300px');
    expect(shell().style.getPropertyValue('--right-panel')).toBe('340px');
    // The rail is there as the sidebar leaves.
    expect(Boolean(document.querySelector('.sidebar-rail'))).toBe(_name === 'sidebar');
    await finishExits();
    expect(panel()).toBeNull();
  });

it('moves tab content on both sides only after a tab change', async () => {
  await openReader();
  for (const panel of [sidebar()!, inspector()!]) {
    expect(panel).not.toHaveAttribute('data-turned');
    const tabs = panel.querySelectorAll<HTMLButtonElement>('[role="tab"]');
    const first = panel.querySelector('[role="tabpanel"]');
    fireEvent.click(tabs[2]);
    expect(panel).toHaveAttribute('data-turned');
    expect(panel.querySelector('[role="tabpanel"]')).not.toBe(first);
    fireEvent.click(tabs[0]);
    expect(panel).toHaveAttribute('data-turned');
  }
});

it('keeps the same panel, with its scroll position, when it is opened again on its way out', async () => {
  await openReader();
  const node = sidebar()!;
  const content = node.querySelector<HTMLElement>('.sidebar-content')!;
  content.scrollTop = 120;
  toggleSidebar();
  toggleSidebar();
  expect(sidebar()).toBe(node);
  expect(phase(node)).toBe('open');
  expect(node.closest('[inert]')).toBeNull();
  await finishExits();
  expect(sidebar()).toBe(node);
  expect(node.querySelector('.sidebar-content')).toBe(content);
  expect(content.scrollTop).toBe(120);
});

it('removes the panels of another document at once, also halfway through an exit', async () => {
  await openReader();
  const [left, right] = [sidebar()!, inspector()!];
  toggleInspector();
  expect(phase(right)).toBe('closing');
  await pick('Second.pdf', 2);
  expect(left.isConnected).toBe(false);
  expect(right.isConnected).toBe(false);
  expect(document.querySelectorAll('.left-sidebar')).toHaveLength(1);
  expect(inspector()).toBeNull();
});

it('plays no panel exit when the document closes with panels open', async () => {
  await openReader();
  const errors = vi.spyOn(console, 'error');
  fireEvent.click(document.querySelector('.document-tab-close, [aria-label^="Close First"]')!);
  await waitFor(() => expect(sidebar()).toBeNull());
  expect(inspector()).toBeNull();
  expect(exits).toHaveLength(0);
  expect(errors).not.toHaveBeenCalled();
});

it('keeps the panels mounted in Focus mode', async () => {
  await openReader();
  const node = sidebar()!;
  fireEvent.keyDown(document.body, { key: 'F', shiftKey: true });
  await waitFor(() => expect(shell().dataset.focusMode).toBe('true'));
  expect(sidebar()).toBe(node);
  expect(phase(node)).toBe('open');
  // Out of reach at once, hidden for good when the exit ends. `display` transitions would not do: Firefox skips them.
  for (const panel of [node, inspector()!]) {
    expect(panel).toHaveAttribute('inert');
    expect(panel).toHaveAttribute('data-away');
    expect(panel).not.toHaveAttribute('hidden');
  }
  await finishExits();
  for (const panel of [node, inspector()!]) {
    expect(panel).not.toBeVisible();
    expect(panel).not.toHaveAttribute('data-away');
  }
  // Where the panels stood depends on whether the tabs showed before; Focus mode's own capsule is no guide.
  expect(shell().dataset.tabsAtRest).toBe('true');
  fireEvent.keyDown(document.body, { key: 'F', shiftKey: true });
  await waitFor(() => expect(node).toBeVisible());
  expect(node).not.toHaveAttribute('inert');
  // Left again before the panels are gone: they turn round where they are.
  fireEvent.keyDown(document.body, { key: 'F', shiftKey: true });
  await waitFor(() => expect(node).toHaveAttribute('data-away'));
  fireEvent.keyDown(document.body, { key: 'F', shiftKey: true });
  await waitFor(() => expect(node).not.toHaveAttribute('data-away'));
  await finishExits();
  expect(node).toBeVisible();
});

it('hides the panels at once in Focus mode under reduced motion', async () => {
  await openReader();
  setMotionPreference('reduced');
  fireEvent.keyDown(document.body, { key: 'F', shiftKey: true });
  await waitFor(() => expect(sidebar()).toHaveAttribute('hidden'));
  expect(inspector()).toHaveAttribute('hidden');
  expect(exits).toHaveLength(0);
});

it('fades the backdrop with the drawer in a narrow window', async () => {
  narrow = true;
  await openReader(false);
  toggleSidebar();
  await waitFor(() => expect(sidebar()).not.toBeNull());
  const backdrop = document.querySelector('.drawer-backdrop')!;
  fireEvent.click(backdrop);
  expect(phase(sidebar())).toBe('closing');
  expect(backdrop.isConnected).toBe(true);
  expect(phase(backdrop)).toBe('closing');
  await finishExits();
  expect(sidebar()).toBeNull();
  expect(backdrop.isConnected).toBe(false);
});

it('removes a panel at once under reduced motion', async () => {
  await openReader();
  setMotionPreference('reduced');
  toggleSidebar();
  expect(sidebar()).toBeNull();
});

it('moves both panels alike, with transitions a reader can turn round', () => {
  const read = (path: string) => readFileSync(path, 'utf8');
  for (const [css, name, from] of [
    [read('src/components/layout/LeftSidebar.css'), 'left-sidebar', '-12px'],
    [read('src/components/layout/RightInspector.css'), 'right-inspector', '12px'],
  ]) {
    expect(css).toContain(`.${name} { transition: opacity var(--dur-2) var(--ease-enter), transform var(--dur-3) var(--ease-standard); }`);
    expect(css).toContain(`@starting-style { .${name} { opacity: 0; transform: translateX(${from}); } }`);
    // Closing and Focus mode share one exit, using standard easing so exit and reversal respond from frame 1.
    const exit = css.slice(css.indexOf(`:is(.presence[data-presence="closing"] > .${name}, .${name}[data-away]) {`)).split('}')[0];
    expect(exit).toContain(`translateX(${from})`);
    expect(exit).toContain('calc(var(--dur-3) * var(--exit-factor))');
    expect(exit).toContain('transition-timing-function: var(--ease-standard)');
    // Over the generic closing keyframe, which could not be turned round.
    expect(exit).toContain('animation: none');
  }
});

it('mounts a preloaded panel without suspending, and keeps a cold-opened panel mounted through reversal', async () => {
  const mounts = vi.fn();
  const Panel = ({ label }: { label: string }) => { mounts(label); return <div>{label}</div>; };

  // Preloaded while closed: first open renders immediately without hitting the Suspense fallback.
  const warmed = preloadable(async () => ({ default: Panel }));
  await warmed.preload();
  function WarmHost({ open }: { open: boolean }) {
    const Loaded = warmed.use(open);
    return open ? <Suspense fallback={<span>loading</span>}><Loaded label="warm" /></Suspense> : null;
  }
  const warmView = render(<WarmHost open={false} />);
  warmView.rerender(<WarmHost open />);
  expect(screen.queryByText('loading')).toBeNull();
  expect(screen.getByText('warm')).toBeTruthy();
  warmView.unmount();

  // Opened cold before preload resolves: turning round mid-exit must keep the same component identity (no remount).
  let resolveCold!: (mod: { default: typeof Panel }) => void;
  const cold = preloadable(() => new Promise<{ default: typeof Panel }>((resolve) => { resolveCold = resolve; }));
  const coldMounts = vi.fn();
  const ColdPanel = () => {
    useEffect(() => { coldMounts(); }, []);
    return <div data-testid="cold" />;
  };
  function ColdHost({ open, keepMounted }: { open: boolean; keepMounted: boolean }) {
    const Loaded = cold.use(open);
    return keepMounted ? <Suspense fallback={<span>loading</span>}><Loaded label="cold" /></Suspense> : null;
  }
  const coldView = render(<ColdHost open={false} keepMounted={false} />);
  coldView.rerender(<ColdHost open keepMounted />);
  expect(screen.getByText('loading')).toBeTruthy();
  await act(async () => { resolveCold({ default: ColdPanel }); });
  const node = await screen.findByTestId('cold');
  expect(coldMounts).toHaveBeenCalledTimes(1);
  // Closing while Presence keeps the DOM mounted, then opening again mid-exit.
  coldView.rerender(<ColdHost open={false} keepMounted />);
  coldView.rerender(<ColdHost open keepMounted />);
  expect(screen.getByTestId('cold')).toBe(node);
  expect(coldMounts).toHaveBeenCalledTimes(1);
});

it('keeps the shell\'s changing values away from the pages, which would all be restyled', () => {
  const read = (path: string) => readFileSync(`${import.meta.dirname}/../src/${path}`, 'utf8');
  const css = read('styles/app.css');
  const stopped = css.slice(css.indexOf('.page-stack {\n  --')).split('}')[0];
  const changing = new Set([
    ...css.match(/^\.app-shell\[data-focus-mode="true"\] \{[^}]*\}/m)![0].matchAll(/(--[\w-]+):/g),
    ...css.matchAll(/transition: (--[\w-]+) [^;]*, (--[\w-]+) /g),
    ...read('App.tsx').matchAll(/'(--(?:left|right|desk|tabs)-[\w-]+)':?/g),
  ].flatMap((match) => match.slice(1)));
  expect(changing.size).toBeGreaterThan(12);
  for (const name of changing) expect(stopped).toContain(`${name}: initial;`);
  // One `:has(…) .page-folio` rule makes browsers recheck every page's folio whenever anything is inserted.
  const rules = (css + read('components/viewer/placeholders.css')).replace(/\/\*[\s\S]*?\*\//g, '');
  expect(rules).toContain('.placeholder-slip ~ .page-folio {');
  expect(rules).not.toMatch(/:has\([^{]*\) \.page-folio[^{]*\{/);
});
