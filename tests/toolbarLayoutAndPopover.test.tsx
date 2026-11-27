// @vitest-environment jsdom

import 'fake-indexeddb/auto';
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
      <div className="top-bar-scroll">
        <Popover label="Toolbar menu" className="test-menu secondary-menu" trigger="Options">
          {() => <><button type="button">First option</button><input aria-label="Second option" /></>}
        </Popover>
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

it('portals the panel into the app shell and keeps it open for pointer and focus events inside it', () => {
  const { shell, track, trigger } = renderPopover();
  trigger.focus();
  fireEvent.click(trigger);
  const panel = screen.getByRole('group', { name: 'Toolbar menu' });
  expect(panel.parentElement).toBe(shell);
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
  const bounds = vi.spyOn(trigger, 'getBoundingClientRect').mockReturnValue(new DOMRect(304, 8, 36, 36));
  vi.spyOn(track, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 320, 52));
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

  bounds.mockReturnValue(new DOMRect(-40, 8, 36, 36));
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
  const { container } = render(<App />);
  const file = new File(['%PDF'], 'Toolbar.pdf', { type: 'application/pdf' });
  Object.defineProperty(file, 'arrayBuffer', { value: async () => new Uint8Array([0x25]).buffer });
  fireEvent.change(screen.getByLabelText('Select a PDF'), { target: { files: [file] } });
  await screen.findByRole('main', { name: 'PDF pages' });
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

it('updates edge fades on resize and scroll and turns vertical wheel input into horizontal scrolling', () => {
  const observers: Array<{ notify: () => void; observe: ReturnType<typeof vi.fn> }> = [];
  vi.stubGlobal('ResizeObserver', class {
    observe = vi.fn();
    disconnect = vi.fn();
    constructor(notify: () => void) { observers.push({ notify, observe: this.observe }); }
  });
  const { container } = render(<App />);
  const track = container.querySelector<HTMLDivElement>('.top-bar-scroll')!;
  let clientWidth = 320;
  let scrollWidth = 500;
  Object.defineProperties(track, {
    clientWidth: { get: () => clientWidth },
    scrollWidth: { get: () => scrollWidth },
  });
  const observer = observers.find(({ observe }) => observe.mock.calls.some(([element]) => element === track))!;
  observer.notify();
  expect(track).toHaveAttribute('data-overflow-left', 'false');
  expect(track).toHaveAttribute('data-overflow-right', 'true');

  expect(fireEvent.wheel(track, { deltaY: 55 })).toBe(false);
  expect(track.scrollLeft).toBe(55);
  fireEvent.scroll(track);
  expect(track).toHaveAttribute('data-overflow-left', 'true');
  expect(track).toHaveAttribute('data-overflow-right', 'true');
  expect(fireEvent.wheel(track, { deltaY: 80, ctrlKey: true })).toBe(true);
  expect(fireEvent.wheel(track, { deltaX: 80, deltaY: 30 })).toBe(true);
  expect(track.scrollLeft).toBe(55);

  track.scrollLeft = 180;
  fireEvent.scroll(track);
  expect(track).toHaveAttribute('data-overflow-right', 'false');

  clientWidth = scrollWidth = 500;
  track.scrollLeft = 0;
  observer.notify();
  expect(track).toHaveAttribute('data-overflow-left', 'false');
  expect(track).toHaveAttribute('data-overflow-right', 'false');
  expect(fireEvent.wheel(track, { deltaY: 55 })).toBe(true);
});
