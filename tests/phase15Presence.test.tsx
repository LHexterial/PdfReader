// @vitest-environment jsdom

import 'fake-indexeddb/auto';
import { readFileSync } from 'node:fs';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useRef, useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AnnotationPopover } from '../src/components/annotations/AnnotationPopover';
import { ToastHost } from '../src/components/layout/ToastHost';
import { EyeRestCard } from '../src/components/reading/EyeRestCard';
import { TranslationSettingsModal } from '../src/components/translation/TranslationSettingsModal';
import { ChapterCard, CHAPTER_CARD_SETTLE_MS } from '../src/components/viewer/ChapterCard';
import PeekCards from '../src/components/viewer/PeekCard';
import { annotationStorage } from '../src/core/storage/db';
import type { OpenDocument } from '../src/store/readerState';
import { AnnotationProvider, useAnnotationActions } from '../src/store/useAnnotationStore';
import { HistoryProvider, useHistoryActions } from '../src/store/useHistoryStore';
import { closePeek, getPeekState, peekCardDomId, schedulePeekClose, showPeek, usePeekState } from '../src/store/usePeekStore';
import { ReaderProvider } from '../src/store/useReaderStore';
import { TranslationProvider, useTranslationActions, useTranslationState } from '../src/store/useTranslationStore';
import { useSheetDragDismiss } from '../src/utils/useSheetDragDismiss';
import { setMotionPreference } from '../src/utils/motion';
import {
  PRESENCE_TIMEOUT_MS, Presence, PresenceList, openOverlay, useModalDialog, usePresenceClosing,
} from '../src/utils/presence';

type FakeAnimation = { finished: Promise<void>; finish: () => void; playState: string; effect: unknown };

let pending: FakeAnimation[] = [];

function fakeAnimation(endTime = 112): FakeAnimation {
  let resolve!: () => void;
  const finished = new Promise<void>((done) => { resolve = done; });
  const animation: FakeAnimation = {
    finished, playState: 'running', effect: { getComputedTiming: () => ({ endTime }) },
    finish: () => { animation.playState = 'finished'; resolve(); },
  };
  return animation;
}

/** Pretends the browser runs a CSS exit animation on every closing wrapper. */
function installAnimations(endTime = 112) {
  Object.defineProperty(Element.prototype, 'getAnimations', {
    configurable: true,
    value(this: Element) {
      if (this.getAttribute('data-presence') !== 'closing') return [];
      const animation = fakeAnimation(endTime);
      pending.push(animation);
      return [animation];
    },
  });
}

async function finishAll() {
  await act(async () => {
    for (const animation of pending.splice(0)) animation.finish();
    await Promise.resolve();
  });
}

function Toggle({ initial = true, children }: { initial?: boolean; children: (show: boolean) => React.ReactNode }) {
  const [show, setShow] = useState(initial);
  return <>
    <button type="button" onClick={() => setShow((value) => !value)}>toggle</button>
    {children(show)}
  </>;
}

beforeEach(() => {
  pending = [];
  setMotionPreference('full');
});

afterEach(() => {
  cleanup();
  closePeek();
  vi.restoreAllMocks();
  delete (Element.prototype as { getAnimations?: unknown }).getAnimations;
  setMotionPreference('system');
  vi.useRealTimers();
});

describe('Phase 15 presence', () => {
  it('unmounts at once where the browser cannot report animations', () => {
    render(<Toggle>{(show) => <Presence show={show}><p>card</p></Presence>}</Toggle>);
    expect(screen.getByText('card')).toBeInTheDocument();
    act(() => screen.getByRole('button').click());
    expect(screen.queryByText('card')).not.toBeInTheDocument();
  });

  it('keeps the last content, inert and marked closing, until the exit animation ends', async () => {
    installAnimations();
    render(<Toggle>{(show) => <Presence show={show}>{show && <p>card</p>}</Presence>}</Toggle>);
    act(() => screen.getByRole('button').click());
    const card = screen.getByText('card');
    const frame = card.parentElement!;
    expect(frame).toHaveAttribute('data-presence', 'closing');
    expect(frame).toHaveAttribute('inert');
    expect(pending).toHaveLength(1);
    await finishAll();
    expect(screen.queryByText('card')).not.toBeInTheDocument();
  });

  it('comes straight back when reopened during its exit', async () => {
    installAnimations();
    render(<Toggle>{(show) => <Presence show={show}><p>card</p></Presence>}</Toggle>);
    act(() => screen.getByRole('button').click());
    act(() => screen.getByRole('button').click());
    expect(screen.getByText('card').parentElement).toHaveAttribute('data-presence', 'open');
    expect(screen.getByText('card').parentElement).not.toHaveAttribute('inert');
    await finishAll();
    expect(screen.getByText('card')).toBeInTheDocument();
  });

  it('falls back to a timeout when an exit animation never reports its end', () => {
    vi.useFakeTimers();
    installAnimations();
    render(<Toggle>{(show) => <Presence show={show}><p>card</p></Presence>}</Toggle>);
    act(() => screen.getByRole('button').click());
    expect(screen.getByText('card')).toBeInTheDocument();
    act(() => { vi.advanceTimersByTime(PRESENCE_TIMEOUT_MS); });
    expect(screen.queryByText('card')).not.toBeInTheDocument();
  });

  it('ignores infinite animations such as spinners', async () => {
    installAnimations(Infinity);
    render(<Toggle>{(show) => <Presence show={show}><p>card</p></Presence>}</Toggle>);
    act(() => screen.getByRole('button').click());
    await act(async () => { await Promise.resolve(); });
    expect(screen.queryByText('card')).not.toBeInTheDocument();
  });

  it('skips the exit animation with reduced motion', () => {
    installAnimations();
    setMotionPreference('reduced');
    render(<Toggle>{(show) => <Presence show={show}><p>card</p></Presence>}</Toggle>);
    act(() => screen.getByRole('button').click());
    expect(screen.queryByText('card')).not.toBeInTheDocument();
    expect(pending).toHaveLength(0);
  });

  it('tells content it is closing', () => {
    installAnimations();
    function Probe() {
      return <p>{usePresenceClosing() ? 'leaving' : 'here'}</p>;
    }
    render(<Toggle>{(show) => <Presence show={show}><Probe /></Presence>}</Toggle>);
    expect(screen.getByText('here')).toBeInTheDocument();
    act(() => screen.getByRole('button').click());
    expect(screen.getByText('leaving')).toBeInTheDocument();
  });

  it('lets removed list items play their exit in place, in order', async () => {
    installAnimations();
    const view = render(<PresenceList items={['a', 'b', 'c']} getKey={(item) => item}>{(item) => <p>{item}</p>}</PresenceList>);
    view.rerender(<PresenceList items={['a', 'c']} getKey={(item) => item}>{(item) => <p>{item}</p>}</PresenceList>);
    expect([...view.container.querySelectorAll('p')].map((node) => node.textContent)).toEqual(['a', 'b', 'c']);
    expect(screen.getByText('b').parentElement).toHaveAttribute('data-presence', 'closing');
    await finishAll();
    expect([...view.container.querySelectorAll('p')].map((node) => node.textContent)).toEqual(['a', 'c']);
  });

  it('does not count a closing overlay as open', async () => {
    installAnimations();
    render(<Toggle>{(show) => <Presence show={show}><div className="peek-card">card</div></Presence>}</Toggle>);
    expect(openOverlay('.peek-card')).toBe(screen.getByText('card'));
    act(() => screen.getByRole('button').click());
    expect(document.querySelector('.peek-card')).not.toBeNull();
    expect(openOverlay('.peek-card')).toBeNull();
    await finishAll();
  });

  it('closes a modal dialog when its exit starts, before it unmounts', async () => {
    installAnimations();
    const close = vi.fn(function (this: HTMLDialogElement) { this.open = false; });
    Object.defineProperties(HTMLDialogElement.prototype, {
      showModal: { configurable: true, value(this: HTMLDialogElement) { this.open = true; } },
      close: { configurable: true, value: close },
    });
    function Modal() {
      const dialog = useRef<HTMLDialogElement>(null);
      useModalDialog(dialog);
      return <dialog ref={dialog} aria-label="settings" />;
    }
    render(<Toggle>{(show) => <Presence show={show}><Modal /></Presence>}</Toggle>);
    const dialog = document.querySelector('dialog')!;
    expect(dialog.open).toBe(true);
    act(() => screen.getByRole('button', { name: 'toggle', hidden: true }).click());
    expect(document.querySelector('dialog')).toBe(dialog);
    expect(dialog.open).toBe(false);
    expect(close).toHaveBeenCalledTimes(1);
    await finishAll();
    expect(document.querySelector('dialog')).toBeNull();
    expect(close).toHaveBeenCalledTimes(1);
  });
});

it('retains the real settings dialog on close and reopens the same modal before its exit ends', async () => {
  installAnimations();
  function Settings() {
    const store = useTranslationActions();
    const { settingsOpen, settingsReady } = useTranslationState();
    return <>
      <button type="button" disabled={!settingsReady} onClick={store.openSettings}>Open settings</button>
      <Presence show={settingsOpen && settingsReady}><TranslationSettingsModal /></Presence>
    </>;
  }
  render(<TranslationProvider><Settings /></TranslationProvider>);
  const open = screen.getByRole('button', { name: 'Open settings' });
  await waitFor(() => expect(open).toBeEnabled());
  fireEvent.click(open);
  const dialog = screen.getByRole<HTMLDialogElement>('dialog');
  expect(dialog.open).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: 'Close translation settings' }));
  expect(dialog).toBeInTheDocument();
  expect(dialog.closest('.presence')).toHaveAttribute('data-presence', 'closing');
  expect(dialog.open).toBe(false);
  fireEvent.click(open);
  expect(screen.getByRole('dialog')).toBe(dialog);
  expect(dialog.open).toBe(true);
  await finishAll();
  expect(dialog.open).toBe(true);
});

it('keeps toast content through exit and gives the closing rule priority over its entrance', async () => {
  const app = readFileSync('src/styles/app.css', 'utf8');
  const annotations = readFileSync('src/styles/annotations.css', 'utf8');
  expect(app).toMatch(/\.history-toast-host\[data-visible="true"\]\[data-presence="closing"\]\s*\{\s*animation: presence-exit/);
  expect(annotations).toMatch(/\.history-toast-host\[data-visible="true"\]\s*\{[^}]*animation: appear/);
  installAnimations();
  function Toast() {
    const history = useHistoryActions();
    return <>
      <button type="button" onClick={() => history.showToast({ key: 'app.copied' })}>Show toast</button>
      <ToastHost />
    </>;
  }
  const view = render(<HistoryProvider><Toast /></HistoryProvider>);
  fireEvent.click(screen.getByRole('button', { name: 'Show toast' }));
  fireEvent.click(screen.getByRole('button', { name: 'Dismiss message' }));
  const host = view.container.querySelector('.history-toast-host')!;
  expect(host).toHaveAttribute('data-visible', 'true');
  expect(host).toHaveAttribute('data-presence', 'closing');
  expect(host).toHaveAttribute('inert');
  expect(host).toHaveTextContent('Copied');
  await finishAll();
  expect(host).toHaveAttribute('data-visible', 'false');
  expect(host).not.toHaveTextContent('Copied');
});

it('releases Escape and the DOM ID while a hover card closes and preserves the newer close timer', async () => {
  installAnimations();
  vi.useFakeTimers();
  const windowId = 'reader';
  const opened = { instance: 1, pages: [], outline: [] } as unknown as OpenDocument;
  function Peeks() {
    const { hover, pinned } = usePeekState();
    return <PeekCards opened={opened} windowId={windowId} hover={hover} pinned={pinned} paper="white" compact={false} onJump={() => {}} />;
  }
  const startPeek = (host: string) => showPeek({
    windowId, docInstance: 1, subject: { kind: 'external', url: `https://${host}` },
    anchor: new DOMRect(10, 10, 50, 12), trigger: 'focus',
  });
  const view = render(<Peeks />);
  let oldId!: string;
  act(() => { oldId = startPeek('one.example'); });
  const first = screen.getByText('one.example').closest('.peek-card')!;
  expect(first.id).toBe(peekCardDomId(windowId));
  act(() => closePeek(oldId));
  expect(first).toBeInTheDocument();
  expect(first.id).toBe('');
  const esc = vi.fn();
  document.addEventListener('keydown', esc, { once: true });
  fireEvent.keyDown(document.body, { key: 'Escape' });
  expect(esc).toHaveBeenCalledOnce();
  act(() => { startPeek('two.example'); });
  expect(view.container.querySelectorAll(`#${peekCardDomId(windowId)}`)).toHaveLength(1);
  expect(view.container.querySelectorAll('.peek-card')).toHaveLength(2);
  act(() => {
    schedulePeekClose(50);
    closePeek(oldId);
    vi.advanceTimersByTime(50);
  });
  expect(getPeekState().hover).toBeNull();
  await finishAll();
  expect(view.container.querySelector('.peek-card')).toBeNull();
});

it('keeps a sheet’s released drag offset throughout its exit', async () => {
  installAnimations();
  function Sheet() {
    const [shown, setShown] = useState(true);
    const ref = useRef<HTMLDivElement>(null);
    useSheetDragDismiss(ref, shown, () => setShown(false));
    return <Presence show={shown}><div className="selection-popover" data-sheet="true" ref={ref}>Sheet</div></Presence>;
  }
  render(<Sheet />);
  const sheet = screen.getByText('Sheet');
  fireEvent.touchStart(sheet, { touches: [{ clientX: 60, clientY: 40 }] });
  fireEvent.touchMove(sheet, { touches: [{ clientX: 61, clientY: 132 }] });
  fireEvent.touchEnd(sheet, { touches: [] });
  expect(sheet.style.transform).toBe('translateY(92px)');
  expect(sheet).not.toHaveAttribute('data-dragging');
  expect(sheet.closest('.presence')).toHaveAttribute('data-presence', 'closing');
  await finishAll();
  expect(sheet).not.toBeInTheDocument();
  const css = readFileSync('src/styles/app.css', 'utf8');
  expect(css).toMatch(/\[data-presence="closing"\][^{]*\[data-sheet="true"\]\s*\{\s*transition: none/);
});

it('stops the eye-rest countdown and input listeners when the card begins closing', async () => {
  installAnimations();
  vi.useFakeTimers();
  const clear = vi.spyOn(window, 'clearInterval');
  const remove = vi.spyOn(window, 'removeEventListener');
  const view = render(<Presence show><EyeRestCard /></Presence>);
  act(() => vi.advanceTimersByTime(0));
  view.rerender(<Presence show={false}><EyeRestCard /></Presence>);
  const card = view.container.querySelector('.eye-rest-card')!;
  expect(card.closest('.presence')).toHaveAttribute('data-presence', 'closing');
  expect(clear).toHaveBeenCalledOnce();
  expect(remove).toHaveBeenCalledWith('wheel', expect.any(Function), true);
  expect(remove).toHaveBeenCalledWith('scroll', expect.any(Function), true);
  await finishAll();
});

it('keeps exit cards centered and only hides auto-scroll while the session card is open', () => {
  const css = readFileSync('src/components/reading/reading.css', 'utf8');
  const app = readFileSync('src/styles/app.css', 'utf8');
  expect(css).toContain(':has(.presence:not([data-presence="closing"]) > .session-end-card)');
  expect(app).toMatch(/\[data-presence="closing"\] > :is\(\.session-end-card, \.eye-rest-card\)\s*\{\s*animation-name: presence-fade/);
  expect(app).toMatch(/@keyframes presence-fade \{ to \{ opacity: 0; \} \}/);
});

it('acknowledges inferred outline arrival and edits silently at the same page, then announces a page crossing', () => {
  vi.useFakeTimers();
  const headings = [
    { id: 'a', title: 'Introduction', pageNumber: 1, source: 'inferred' as const, items: [] },
    { id: 'b', title: 'Methods', pageNumber: 4, source: 'inferred' as const, items: [] },
  ];
  const card = (outline: OpenDocument['outline'], currentPage: number) => <ChapterCard outline={outline} currentPage={currentPage}
    numPages={5} navigationSequence={0} instance={1} depth={1} />;
  const view = render(card([], 1));
  const advance = () => act(() => vi.advanceTimersByTime(CHAPTER_CARD_SETTLE_MS));
  view.rerender(card(headings, 1));
  advance();
  expect(view.container.querySelector('.chapter-card')).toBeNull();
  view.rerender(card([{ ...headings[0], title: 'Overview' }, headings[1]], 1));
  advance();
  expect(view.container.querySelector('.chapter-card')).toBeNull();
  view.rerender(card(headings, 4));
  advance();
  expect(view.container.querySelector('.chapter-card')).toHaveTextContent('Methods');
});

it('tears down annotation-card listeners without moving the exiting card', async () => {
  installAnimations();
  const note = {
    id: 'phase15-note', documentId: 'phase15-doc', pageNumber: 1, kind: 'highlight' as const, color: 'amber' as const,
    rects: [{ x: 0.1, y: 0.1, width: 0.2, height: 0.02 }], quote: 'Excerpt', comment: '', createdAt: 1, updatedAt: 1,
  };
  await annotationStorage.save(note);
  let actions!: ReturnType<typeof useAnnotationActions>;
  function Annotation() {
    actions = useAnnotationActions();
    return <>
      <main className="reader-scroll" data-active-window="true" />
      <AnnotationPopover documentId={note.documentId} layout="reader" focusMode={false} />
    </>;
  }
  const windowRemove = vi.spyOn(window, 'removeEventListener');
  const documentRemove = vi.spyOn(document, 'removeEventListener');
  const view = render(<ReaderProvider><AnnotationProvider><Annotation /></AnnotationProvider></ReaderProvider>);
  await act(async () => { await actions.openDocument(note.documentId); });
  act(() => actions.openPopover(note.id, 1, new DOMRect(100, 100, 50, 15)));
  const card = view.container.querySelector<HTMLElement>('.annotation-popover')!;
  const { left, top } = card.style;
  expect(left).toBeTruthy();
  act(() => actions.closePopover());
  expect(card.closest('.presence')).toHaveAttribute('data-presence', 'closing');
  expect(card.style.top).toBe(top);
  expect(card.style.left).toBe(left);
  expect(documentRemove).toHaveBeenCalledWith('pointerdown', expect.any(Function), true);
  expect(documentRemove).toHaveBeenCalledWith('click', expect.any(Function), true);
  expect(windowRemove).toHaveBeenCalledWith('resize', actions.closePopover);
  await finishAll();
});
