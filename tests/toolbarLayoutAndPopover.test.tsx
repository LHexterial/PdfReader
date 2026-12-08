// @vitest-environment jsdom

import 'fake-indexeddb/auto';
import { readFileSync } from 'node:fs';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import App from '../src/App';
import { Popover } from '../src/components/layout/controls';

vi.mock('../src/core/pdf/loadPdf', () => ({
  loadPdf: () => ({
    promise: Promise.resolve({
      numPages: 2,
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
  PdfViewer: () => <main aria-label="PDF pages" />,
}));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function renderPopover() {
  const { container } = render(<div className="app-shell">
    <header className="top-bar">
      <div className="top-bar-scroll-wrap">
        <div className="top-bar-scroll">
          <Popover label="Toolbar menu" className="test-menu secondary-menu" trigger="Options">
            {() => <><button type="button">First option</button><input aria-label="Second option" /></>}
          </Popover>
        </div>
      </div>
    </header>
    <button type="button">Outside</button>
  </div>);
  return {
    shell: container.querySelector('.app-shell')!,
    track: container.querySelector('.top-bar-scroll')!,
    trigger: screen.getByRole('button', { name: 'Toolbar menu' }),
  };
}

async function renderReader() {
  const { container } = render(<App />);
  const file = new File(['%PDF'], 'Toolbar.pdf', { type: 'application/pdf' });
  Object.defineProperty(file, 'arrayBuffer', { value: async () => new Uint8Array([0x25]).buffer });
  fireEvent.change(screen.getByLabelText('Select a PDF'), { target: { files: [file] } });
  await screen.findByRole('main', { name: 'PDF pages' });
  return container;
}

it('portals the panel into the app shell and keeps it open for pointer and focus events inside it', () => {
  const { shell, track, trigger } = renderPopover();
  trigger.focus();
  fireEvent.click(trigger);
  const panel = screen.getByRole('group', { name: 'Toolbar menu' });
  // The panel sits in the box-less exit-animation wrapper directly inside the shell.
  expect(panel.parentElement).toHaveClass('presence');
  expect(panel.parentElement?.parentElement).toBe(shell);
  expect(track).not.toContainElement(panel);
  expect(panel).toHaveClass('test-menu-panel', 'secondary-menu-panel');
  expect(trigger).toHaveAttribute('aria-controls', panel.id);

  const first = within(panel).getByRole('button', { name: 'First option' });
  fireEvent.keyDown(trigger, { key: 'Tab' });
  expect(first).toHaveFocus();
  fireEvent.keyDown(first, { key: 'Tab', shiftKey: true });
  expect(trigger).toHaveFocus();

  const input = within(panel).getByRole('textbox', { name: 'Second option' });
  fireEvent.pointerDown(input);
  act(() => input.focus());
  fireEvent.click(input);
  expect(trigger).toHaveAttribute('aria-expanded', 'true');

  fireEvent.keyDown(input, { key: 'Escape' });
  expect(panel).not.toBeInTheDocument();
  expect(trigger).toHaveFocus();

  const outside = screen.getByRole('button', { name: 'Outside' });
  fireEvent.click(trigger);
  fireEvent.pointerDown(outside);
  expect(trigger).toHaveAttribute('aria-expanded', 'false');

  fireEvent.click(trigger);
  act(() => outside.focus());
  expect(trigger).toHaveAttribute('aria-expanded', 'false');
});

it('clamps popover coordinates to the viewport and follows a scrolling toolbar trigger', () => {
  vi.stubGlobal('innerWidth', 320);
  vi.stubGlobal('innerHeight', 240);
  const { trigger, track } = renderPopover();
  const bounds = vi.spyOn(trigger, 'getBoundingClientRect').mockReturnValue(new DOMRect(280, 8, 36, 36));
  vi.spyOn(track, 'getBoundingClientRect').mockReturnValue(new DOMRect(44, 0, 244, 52));
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 226, 152));

  fireEvent.click(trigger);
  const panel = screen.getByRole('group', { name: 'Toolbar menu' });
  expect(panel).toHaveStyle({ left: '86px', top: '51px', maxHeight: '181px' });
  expect(panel.style.getPropertyValue('--popover-max-width')).toBe('304px');

  vi.stubGlobal('innerWidth', 312);
  fireEvent(window, new Event('resize'));
  expect(panel).toHaveStyle({ left: '78px' });

  bounds.mockReturnValue(new DOMRect(22, 8, 36, 36));
  fireEvent.scroll(track);
  expect(panel).toHaveStyle({ left: '8px', top: '51px' });

  bounds.mockReturnValue(new DOMRect(8, 8, 36, 36));
  fireEvent.scroll(track);
  expect(panel).not.toBeInTheDocument();
});

it('flips a tall panel above its trigger and caps its height within the visual viewport', () => {
  const viewport = Object.assign(new EventTarget(), { width: 200, height: 210, offsetLeft: 40, offsetTop: 25 });
  vi.stubGlobal('visualViewport', viewport);
  const { trigger } = renderPopover();
  vi.spyOn(trigger, 'getBoundingClientRect').mockReturnValue(new DOMRect(180, 188, 36, 36));
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 226, 270));

  fireEvent.click(trigger);
  const panel = screen.getByRole('group', { name: 'Toolbar menu' });
  expect(panel).toHaveStyle({ left: '48px', top: '33px', maxHeight: '148px' });
  expect(panel.style.getPropertyValue('--popover-max-width')).toBe('184px');

  viewport.offsetTop = 55;
  viewport.dispatchEvent(new Event('scroll'));
  expect(panel).toHaveStyle({ top: '63px', maxHeight: '118px' });

  viewport.offsetLeft = 10;
  viewport.dispatchEvent(new Event('resize'));
  expect(panel).toHaveStyle({ left: '18px' });
});

it('keeps one pair of direct toolbar history buttons while the compact annotation menu is open', async () => {
  const container = await renderReader();
  const track = container.querySelector<HTMLDivElement>('.top-bar-scroll')!;
  const history = track.querySelector('.toolbar-history-actions')!;
  const undo = screen.getByRole('button', { name: 'Undo' });
  const redo = screen.getByRole('button', { name: 'Redo' });
  expect(history).toContainElement(undo);
  expect(history).toContainElement(redo);
  expect(track.querySelector('.wide-annotation-tools')).not.toContainElement(undo);

  const trigger = screen.getByRole('button', { name: 'Annotation tools' });
  fireEvent.click(trigger);
  const panel = container.querySelector<HTMLDivElement>('.compact-annotation-tools-panel')!;
  const note = within(panel).getByRole('button', { name: 'Place sticky note' });
  await waitFor(() => expect(note).toBeEnabled());
  expect(track).not.toContainElement(panel);
  expect(screen.getByRole('button', { name: 'Undo' })).toBe(undo);
  expect(screen.getByRole('button', { name: 'Redo' })).toBe(redo);
  fireEvent.click(note);
  expect(panel).not.toBeInTheDocument();
  expect(within(track).getByRole('button', { name: 'Select text' })).toHaveAttribute('aria-pressed', 'false');
});

it('bounds the toolbar, workspace, and document tabs to the app grid', () => {
  const appCss = readFileSync('src/styles/app.css', 'utf8');
  const annotationsCss = readFileSync('src/styles/annotations.css', 'utf8');
  const rule = (css: string, selector: string) => css.split(selector + ' {')[1]?.split('}')[0];
  expect(rule(appCss, '.app-shell')).toContain('grid-template-columns: minmax(0, 1fr);');
  expect(rule(appCss, '.app-shell')).toContain('overflow: hidden;');
  for (const [css, selector] of [
    [appCss, '.reader-chrome'], [appCss, '.top-bar'], [appCss, '.workspace'], [annotationsCss, '.document-tabs'],
  ]) {
    expect(rule(css, selector)).toMatch(/^\s*width: 100%;$/m);
    expect(rule(css, selector)).toMatch(/^\s*min-width: 0;$/m);
  }
  const scrollWrap = rule(appCss, '.top-bar-scroll-wrap');
  expect(scrollWrap).toContain('flex: 1 1 0%;');
  expect(scrollWrap).toContain('min-width: 0;');
  expect(scrollWrap).toContain('overflow: hidden;');
});

it('pins both sidebar toggles outside the track and accepts wheel input across the narrow toolbar', async () => {
  vi.stubGlobal('innerWidth', 390);
  const container = await renderReader();
  const header = container.querySelector<HTMLElement>('.top-bar')!;
  const [leftPin, wrap, rightPin] = Array.from(header.children);
  expect(leftPin).toHaveClass('top-bar-pin-left');
  expect(wrap).toHaveClass('top-bar-scroll-wrap');
  expect(rightPin).toHaveClass('top-bar-pin-right');
  const track = wrap.querySelector<HTMLElement>('.top-bar-scroll')!;
  const leftToggle = within(header).getByRole('button', { name: 'Show navigation' });
  const rightToggle = within(header).getByRole('button', { name: 'Show inspector' });
  expect(Array.from(leftPin.children)).toEqual([leftToggle]);
  expect(Array.from(rightPin.children)).toEqual([rightToggle]);
  expect(track).not.toContainElement(leftToggle);
  expect(track).not.toContainElement(rightToggle);
  expect(header.querySelector('.top-bar-scroll-btn')).toBeNull();

  fireEvent.click(leftToggle);
  expect(leftToggle).toHaveAccessibleName('Hide navigation');
  fireEvent.click(leftToggle);
  expect(leftToggle).toHaveAccessibleName('Show navigation');
  fireEvent.click(rightToggle);
  expect(rightToggle).toHaveAccessibleName('Hide inspector');
  fireEvent.click(rightToggle);
  expect(rightToggle).toHaveAccessibleName('Show inspector');

  Object.defineProperties(track, {
    clientWidth: { value: 300 },
    scrollWidth: { value: 800 },
  });
  expect(fireEvent.wheel(rightToggle, { deltaY: 2, deltaMode: 1 })).toBe(false);
  expect(track.scrollLeft).toBe(56);
  expect(fireEvent.wheel(header, { deltaY: 1, deltaMode: 2 })).toBe(false);
  expect(track.scrollLeft).toBe(296);
  expect(fireEvent.wheel(leftToggle, { deltaY: -16 })).toBe(false);
  expect(track.scrollLeft).toBe(280);
  expect(fireEvent.wheel(rightToggle, { deltaX: 1, deltaY: 300 })).toBe(false);
  expect(track.scrollLeft).toBe(500);
  expect(track).toHaveAttribute('data-overflow-left', 'true');
  expect(track).toHaveAttribute('data-overflow-right', 'false');
  expect(fireEvent.wheel(leftToggle, { deltaY: -600 })).toBe(false);
  expect(track.scrollLeft).toBe(0);
  expect(track).toHaveAttribute('data-overflow-left', 'false');
  expect(track).toHaveAttribute('data-overflow-right', 'true');
});

it('updates edge fades as toolbar contents and dimensions change while preserving native wheel input', async () => {
  const observers: Array<{ notify: () => void; observe: ReturnType<typeof vi.fn> }> = [];
  vi.stubGlobal('ResizeObserver', class {
    observe = vi.fn();
    disconnect = vi.fn();
    constructor(notify: () => void) { observers.push({ notify, observe: this.observe }); }
  });
  const { container } = render(<App />);
  const header = container.querySelector<HTMLElement>('.top-bar')!;
  const track = container.querySelector<HTMLDivElement>('.top-bar-scroll')!;
  let clientWidth = 320;
  let scrollWidth = 500;
  Object.defineProperties(track, {
    clientWidth: { get: () => clientWidth },
    scrollWidth: { get: () => scrollWidth },
  });
  const observer = observers.find(({ observe }) => observe.mock.calls.some(([element]) => element === track))!;
  expect(observer.observe).toHaveBeenCalledWith(header);
  for (const child of track.children) expect(observer.observe).toHaveBeenCalledWith(child);
  observer.notify();
  expect(track).toHaveAttribute('data-overflow-left', 'false');
  expect(track).toHaveAttribute('data-overflow-right', 'true');

  expect(fireEvent.wheel(track, { deltaY: 55 })).toBe(false);
  expect(track.scrollLeft).toBe(55);
  expect(track).toHaveAttribute('data-overflow-left', 'true');
  expect(track).toHaveAttribute('data-overflow-right', 'true');
  expect(fireEvent.wheel(header, { deltaY: 80, ctrlKey: true })).toBe(true);
  expect(fireEvent.wheel(header, { deltaX: 80, deltaY: 30 })).toBe(true);
  expect(fireEvent.wheel(header, { deltaX: 55, deltaY: 55 })).toBe(true);
  expect(track.scrollLeft).toBe(55);

  track.scrollLeft = 180;
  fireEvent.scroll(track);
  expect(track).toHaveAttribute('data-overflow-right', 'false');

  clientWidth = 500;
  scrollWidth = 500.5;
  track.scrollLeft = 0;
  fireEvent(window, new Event('resize'));
  expect(track).toHaveAttribute('data-overflow-left', 'false');
  expect(track).toHaveAttribute('data-overflow-right', 'false');
  expect(fireEvent.wheel(header, { deltaY: 55 })).toBe(true);
  expect(track.scrollLeft).toBe(0);

  const newGroup = document.createElement('div');
  scrollWidth = 640;
  await act(async () => { track.appendChild(newGroup); });
  expect(observer.observe).toHaveBeenCalledWith(newGroup);
  expect(track).toHaveAttribute('data-overflow-right', 'true');
  await act(async () => { newGroup.remove(); });
});
