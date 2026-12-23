// @vitest-environment jsdom

import 'fake-indexeddb/auto';
import { readFileSync } from 'node:fs';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import App from '../src/App';
import { Popover } from '../src/components/layout/controls';
import { useShellCommands } from '../src/components/layout/shellActions';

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
  PdfViewer: () => {
    const commands = useShellCommands();
    return <main aria-label="PDF pages">
      <button type="button" onClick={commands?.openToolbarEditor}>Open toolbar editor</button>
    </main>;
  },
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

it('closes the theme menu when More opens without an outside pointer event', () => {
  render(<App />);
  const theme = screen.getByRole('button', { name: 'Reading theme' });
  fireEvent.click(theme);
  expect(screen.getByRole('group', { name: 'Reading theme' })).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'More' }));
  expect(theme).toHaveAttribute('aria-expanded', 'false');
  expect(screen.queryByRole('group', { name: 'Reading theme' })).toBeNull();
  expect(screen.getByRole('group', { name: 'More' })).toBeInTheDocument();
});

it.each([
  ['Command palette', { key: 'k', ctrlKey: true }],
  ['Keyboard shortcuts', { key: '?', shiftKey: true }],
] as const)('closes an open menu when the %s dialog opens by shortcut', async (name, shortcut) => {
  render(<App />);
  const theme = screen.getByRole('button', { name: 'Reading theme' });
  fireEvent.click(theme);
  expect(theme).toHaveAttribute('aria-expanded', 'true');

  fireEvent.keyDown(document, shortcut);
  expect(await screen.findByRole('dialog', { name })).toBeInTheDocument();
  expect(theme).toHaveAttribute('aria-expanded', 'false');
});

it('hands off between the theme menu, the open-documents list, the toolbar context menu, and the editor', async () => {
  vi.stubGlobal('innerWidth', 1280);
  const container = await renderReader();
  fireEvent.click(screen.getByRole('button', { name: 'Hide navigation' }));
  const theme = screen.getByRole('button', { name: 'Reading theme' });
  const buffers = within(screen.getByRole('navigation', { name: 'Navigation rail' }))
    .getByRole('button', { name: 'Open documents' });
  const pill = container.querySelector('.annotation-pill')!;

  fireEvent.click(theme);
  fireEvent.click(buffers);
  expect(await screen.findByRole('dialog', { name: 'Open documents' })).toBeInTheDocument();
  expect(theme).toHaveAttribute('aria-expanded', 'false');

  fireEvent.contextMenu(pill);
  expect(screen.queryByRole('dialog', { name: 'Open documents' })).toBeNull();
  expect(container.querySelector('.toolbar-context-menu')).toBeInTheDocument();

  fireEvent.click(theme);
  expect(theme).toHaveAttribute('aria-expanded', 'true');
  expect(container.querySelector('.toolbar-context-menu')).toBeNull();
  fireEvent.contextMenu(pill);
  expect(theme).toHaveAttribute('aria-expanded', 'false');

  fireEvent.click(theme);
  expect(theme).toHaveAttribute('aria-expanded', 'true');
  fireEvent.click(screen.getByRole('button', { name: 'Open toolbar editor' }));
  expect(await screen.findByRole('region', { name: 'Customize toolbar' })).toBeInTheDocument();
  expect(theme).toHaveAttribute('aria-expanded', 'false');
});

it('keeps one pair of history buttons in the annotation pill while the compact annotation menu is open', async () => {
  const container = await renderReader();
  const pill = container.querySelector<HTMLDivElement>('.annotation-pill')!;
  const history = pill.querySelector('.toolbar-history-actions')!;
  const undo = screen.getByRole('button', { name: 'Undo' });
  const redo = screen.getByRole('button', { name: 'Redo' });
  expect(history).toContainElement(undo);
  expect(history).toContainElement(redo);
  expect(pill.querySelector('.wide-annotation-tools')).not.toContainElement(undo);
  expect(container.querySelector('.top-bar')).not.toContainElement(undo);

  const trigger = screen.getByRole('button', { name: 'Annotation tools' });
  fireEvent.click(trigger);
  const panel = container.querySelector<HTMLDivElement>('.compact-annotation-tools-panel')!;
  const note = within(panel).getByRole('button', { name: 'Place sticky note' });
  await waitFor(() => expect(note).toBeEnabled());
  expect(pill).not.toContainElement(panel);
  expect(screen.getByRole('button', { name: 'Undo' })).toBe(undo);
  expect(screen.getByRole('button', { name: 'Redo' })).toBe(redo);
  fireEvent.click(note);
  expect(panel).not.toBeInTheDocument();
  expect(within(pill).getByRole('button', { name: 'Select text' })).toHaveAttribute('aria-pressed', 'false');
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
  // Phase 16: a three-column grid whose side columns shrink, so nothing in the top bar scrolls sideways.
  expect(rule(appCss, '.top-bar')).toContain('grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);');
  expect(appCss).not.toContain('.top-bar-scroll');
});

it('pins the sidebar toggles to the ends of the narrow top bar and leaves plain wheel input alone', async () => {
  vi.stubGlobal('innerWidth', 390);
  const container = await renderReader();
  const header = container.querySelector<HTMLElement>('.top-bar')!;
  const start = header.querySelector<HTMLElement>('.top-bar-start')!;
  const end = header.querySelector<HTMLElement>('.top-bar-end')!;
  expect(header.firstElementChild).toBe(start);
  expect(header.lastElementChild).toBe(end);
  const leftToggle = within(header).getByRole('button', { name: 'Show navigation' });
  const rightToggle = within(header).getByRole('button', { name: 'Show inspector' });
  expect(start).toContainElement(leftToggle);
  expect(end).toContainElement(rightToggle);
  expect(header.querySelector('.top-bar-scroll-btn')).toBeNull();

  fireEvent.click(leftToggle);
  expect(leftToggle).toHaveAccessibleName('Hide navigation');
  fireEvent.click(leftToggle);
  expect(leftToggle).toHaveAccessibleName('Show navigation');
  fireEvent.click(rightToggle);
  expect(rightToggle).toHaveAccessibleName('Hide inspector');
  fireEvent.click(rightToggle);
  expect(rightToggle).toHaveAccessibleName('Show inspector');
  expect(fireEvent.wheel(header, { deltaY: 55 })).toBe(true);
  expect(fireEvent.wheel(header, { deltaY: 80, ctrlKey: true })).toBe(false);
});

it('keeps the More menu open while settings change, and closes it for commands and ways of reading', async () => {
  vi.stubGlobal('innerWidth', 1280);
  await renderReader();
  const more = screen.getByRole('button', { name: 'More' });
  const panel = () => screen.getByRole('group', { name: 'More' });
  const row = (name: string) => within(panel()).getByRole('button', { name });
  fireEvent.click(more);
  // Twice each, so the next test finds the settings as they were.
  for (const name of ['Navigation panel', 'Inspector', 'Trim margins', 'Two-page view'].flatMap(name => [name, name])) {
    const before = row(name).getAttribute('aria-pressed');
    fireEvent.click(row(name));
    await waitFor(() => expect(row(name)).toHaveAttribute('aria-pressed', before === 'true' ? 'false' : 'true'));
    expect(more).toHaveAttribute('aria-expanded', 'true');
  }
  for (const name of ['Fit page', 'Fit column', 'Fit width', ...Array<string>(4).fill('Rotate clockwise')]) {
    fireEvent.click(row(name));
    expect(more).toHaveAttribute('aria-expanded', 'true');
  }

  fireEvent.click(row('Reading aids'));
  const aids = within(screen.getByRole('group', { name: 'Reading aids' }));
  const ruler = aids.getByRole('button', { name: 'Reading ruler' });
  for (const pressed of ['true', 'false']) {
    fireEvent.click(ruler);
    await waitFor(() => expect(ruler).toHaveAttribute('aria-pressed', pressed));
    expect(more).toHaveAttribute('aria-expanded', 'true');
  }

  // Auto-scroll waits while a menu is open, so it has to close it.
  fireEvent.click(aids.getByRole('button', { name: 'Auto-scroll' }));
  expect(more).toHaveAttribute('aria-expanded', 'false');
  fireEvent.click(more);
  fireEvent.click(row('Command palette'));
  expect(more).toHaveAttribute('aria-expanded', 'false');
});
