// @vitest-environment jsdom

import 'fake-indexeddb/auto';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import App from '../src/App';
import type { AidId } from '../src/components/layout/TopBar';
import { enMessages } from '../src/i18n/en';
import { menuAction } from './shellHelpers';

const previewQuery = '(hover: hover) and (pointer: fine) and (min-height: 640px)';
const rows = {
  lamp: ['Reading lamp', 'spot-lamp', 'aids.preview.lamp'],
  ruler: ['Reading ruler', 'spot-ruler', 'aids.preview.ruler'],
  'auto-scroll': ['Auto-scroll', 'spot-autoscroll', 'aids.preview.autoScroll'],
  gloss: ['Inline word gloss', 'spot-vocabulary', 'aids.preview.gloss'],
  focus: ['Focus mode', 'spot-focus', 'aids.preview.focus'],
  bookmark: ['Page bookmark', 'ribbon-drop', 'aids.preview.bookmark'],
} as const satisfies Record<AidId, [string, string, keyof typeof enMessages]>;

vi.mock('../src/core/pdf/loadPdf', () => ({
  loadPdf: () => ({
    promise: Promise.resolve({
      numPages: 1,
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
  PdfViewer: () => <main className="reader-scroll" aria-label="PDF pages" />,
}));

let disableLamp = false;
vi.mock('../src/components/layout/shellActions', async (importOriginal) => {
  const original = await importOriginal<typeof import('../src/components/layout/shellActions')>();
  return {
    ...original,
    useShellActions: (forToolbar?: boolean) => original.useShellActions(forToolbar)
      .map((action) => disableLamp && action.id === 'lamp' ? { ...action, disabled: true } : action),
  };
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  disableLamp = false;
});

async function openReader(previews = true) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: previews && query === previewQuery, addEventListener() {}, removeEventListener() {},
  }));
  render(<App />);
  const file = new File(['%PDF'], 'Preview.pdf', { type: 'application/pdf' });
  Object.defineProperty(file, 'arrayBuffer', { value: async () => new Uint8Array([0x25]).buffer });
  fireEvent.change(await screen.findByLabelText('Select a PDF'), { target: { files: [file] } });
  await screen.findByRole('main', { name: 'PDF pages' });
}

function panel() {
  return screen.getByRole('group', { name: 'Reading aids' });
}

async function expectPreview([, art, key]: typeof rows[AidId]) {
  const plate = panel().querySelector<HTMLElement>('.aid-preview')!;
  expect(plate).toHaveAttribute('aria-hidden', 'true');
  expect(plate.parentElement).toBe(panel());
  await within(plate).findByText(enMessages[key]);
  expect(plate.querySelector('[data-ornament]')).toHaveAttribute('data-ornament', art);
  expect(plate.querySelector('[data-ornament]')).toHaveAttribute('data-still', 'true');
}

it('describes every reading aid and keeps the last hovered preview on leave', async () => {
  await openReader();
  fireEvent.pointerEnter(menuAction('Reading aids'));
  await expectPreview(rows.lamp);
  expect(within(panel()).getAllByRole('button')).toHaveLength(Object.keys(rows).length);
  for (const row of Object.values(rows)) {
    const button = within(panel()).getByRole('button', { name: row[0] });
    expect(button).toHaveAccessibleDescription(enMessages[row[2]]);
    fireEvent.pointerEnter(button);
    fireEvent.pointerLeave(button);
    await expectPreview(row);
  }
  fireEvent.pointerEnter(menuAction('Windows'));
  expect(screen.getByRole('group', { name: 'Windows' }).querySelector('.aid-preview')).toBeNull();
});

it('follows keyboard focus and restores focus to the trigger on exit', async () => {
  await openReader();
  const trigger = menuAction('Reading aids');
  fireEvent.keyDown(trigger, { key: 'ArrowLeft' });
  const first = within(panel()).getByRole('button', { name: 'Reading lamp' });
  expect(first).toHaveFocus();
  await expectPreview(rows.lamp);
  fireEvent.keyDown(first, { key: 'ArrowDown' });
  const second = within(panel()).getByRole('button', { name: 'Reading ruler' });
  expect(second).toHaveFocus();
  await expectPreview(rows.ruler);
  fireEvent.keyDown(second, { key: 'ArrowRight' });
  expect(trigger).toHaveFocus();
  expect(screen.queryByRole('group', { name: 'Reading aids' })).toBeNull();
});

it('starts on the first enabled aid but also previews disabled rows', async () => {
  disableLamp = true;
  await openReader();
  fireEvent.pointerEnter(menuAction('Reading aids'));
  await expectPreview(rows.ruler);
  const lamp = within(panel()).getByRole('button', { name: 'Reading lamp' });
  expect(lamp).toBeDisabled();
  fireEvent.pointerEnter(lamp);
  await expectPreview(rows.lamp);
});

it('keeps descriptions without a visual plate when the media query does not match', async () => {
  await openReader(false);
  fireEvent.click(menuAction('Reading aids'));
  expect(panel().querySelector('.aid-preview')).toBeNull();
  expect(within(panel()).getByRole('button', { name: 'Reading lamp' }))
    .toHaveAccessibleDescription(enMessages['aids.preview.lamp']);
});
