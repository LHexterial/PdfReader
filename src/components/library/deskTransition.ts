import { flushSync } from 'react-dom';
import { isLibraryOpen } from '../../store/libraryView';
import { abortActiveViewTransition, canRunViewTransition, runViewTransition } from '../../utils/motion';
import { DURATION } from '../../utils/motionTokens';
import { getActiveReader } from '../../utils/readerDom';
import './deskTransition.css';

/** Longest a chunk or the shelf's data may hold a switch back. After it, the switch is immediate. */
export const HANDOFF_WAIT_MS = 200;
const HERO = 'lexipdf-doc-hero';
const TITLE = 'lexipdf-doc-title';
const TOOLS = 'lexipdf-doc-tools';

type Side = { hero?: HTMLElement; title?: HTMLElement; tools?: HTMLElement; spine?: boolean };
type Commit = (activate: () => void, opening?: AbortSignal) => Promise<void>;
type Handoff = {
  documentId: string; toDesk: boolean; root: HTMLElement;
  /** Aborted when a newer switch replaces this one, or its document couldn't open. */
  signal: AbortSignal;
  loadViewer(): Promise<unknown>; currentPage(): number;
};

/** The node, if any of it can be seen inside its scroller. */
function seen(node?: HTMLElement | null, scroller?: Element | null) {
  if (!node) return;
  const box = node.getBoundingClientRect();
  const area = scroller?.getBoundingClientRect();
  const top = Math.max(0, area?.top ?? 0), bottom = Math.min(innerHeight, area?.bottom ?? innerHeight);
  return box.width > 0 && box.bottom > top && box.top < bottom ? node : undefined;
}

/** The document on the desk: its spine, its card in the Library, or its row among the recent ones. */
function deskSide(root: HTMLElement, documentId: string): Side {
  const card = document.getElementById('lib-' + documentId);
  const scroller = root.querySelector('.welcome-scroll');
  // Books that are still settling on their first visit have nowhere to land yet.
  if (card?.matches('.spine')) return { hero: card.closest('[data-settle]') ? undefined : seen(card, scroller), spine: true };
  const thumb = card ? card.querySelector<HTMLElement>('.recent-thumb')
    : [...root.querySelectorAll<HTMLElement>('.recent-thumb[data-document-id]')].find(node => node.dataset.documentId === documentId);
  return { hero: seen(thumb, scroller), title: seen(card?.querySelector<HTMLElement>('.library-card-title'), scroller) };
}

function readerSide(root: HTMLElement, page: number): Side {
  const reader = getActiveReader(root);
  return { hero: seen(reader?.querySelector<HTMLElement>(`.pdf-page[data-page-number="${page}"]`), reader),
    title: seen(root.querySelector<HTMLElement>('.top-bar .document-title')),
    // The page passes in front of everything else, so the toolbar floating over it comes along.
    tools: seen(root.querySelector<HTMLElement>('.annotation-pill')) };
}

/** Snapshots ignore the scroller around a page, so the part under the bars is cut off here. */
function clip(page: HTMLElement, reader: Element) {
  const box = page.getBoundingClientRect(), area = reader.getBoundingClientRect();
  const cut = [area.top - box.top, box.right - area.right, box.bottom - area.bottom, area.left - box.left].map(edge => Math.max(0, edge));
  if (cut.some(Boolean)) page.style.clipPath = `inset(${cut.map(edge => edge + 'px').join(' ')})`;
}

const shelfOf = (hero?: HTMLElement) => hero?.closest<HTMLElement>('.shelf-row');

function putBack(spine: HTMLElement) {
  delete spine.dataset.pulling;
  spine.dataset.landing = '';
  setTimeout(() => { delete spine.dataset.landing; }, DURATION[2] + 50);
}

/** The shelf or list, once the Library shows one. Its books wait for their years, and its first mount for its chunk. */
async function libraryShown(root: HTMLElement, until: number) {
  while (isLibraryOpen() && performance.now() < until && !root.querySelector('.library-view :is(.spine, .library-card)')) {
    await new Promise(resolve => setTimeout(resolve, 4));
  }
}

/**
 * Plan W7 · a document travels between the desk and the reader. This starts the moment it is asked for: a spine is
 * pulled while its file loads, and the morph takes it from wherever it is, so nothing waits for the pull.
 */
export async function prepareHandoff({ documentId, toDesk, root, signal, loadViewer, currentPage }: Handoff): Promise<Commit> {
  const until = performance.now() + HANDOFF_WAIT_MS;
  const side = (desk: boolean) => desk ? deskSide(root, documentId) : readerSide(root, currentPage());
  if (!toDesk && !signal.aborted) {
    const { hero, spine } = side(true);
    if (hero && spine) {
      hero.dataset.pulling = '';
      signal.addEventListener('abort', () => putBack(hero), { once: true });
    }
  }
  if (!toDesk) await loadViewer();
  else if (isLibraryOpen()) await import('./LibraryView');

  return (activate, opening) => new Promise(resolve => {
    const stopped = () => signal.aborted || opening?.aborted;
    if (stopped()) return resolve();
    const from = side(!toDesk);
    let to: Side = {};
    if (!from.hero || !canRunViewTransition()) {
      activate();
      return resolve();
    }
    const html = document.documentElement;
    const name = ({ hero, title, tools }: Side, desk: boolean) => {
      hero?.style.setProperty('view-transition-name', HERO);
      title?.style.setProperty('view-transition-name', TITLE);
      tools?.style.setProperty('view-transition-name', TOOLS);
      const reader = getActiveReader(root);
      if (hero && !desk && reader) clip(hero, reader);
      // A shelf that was never painted skips its books, and the browser would leave this one out of the picture.
      shelfOf(hero)?.style.setProperty('content-visibility', 'visible');
    };
    const clear = ({ hero, title, tools }: Side) => {
      for (const node of [hero, title, tools]) node?.style.removeProperty('view-transition-name');
      hero?.style.removeProperty('clip-path');
      shelfOf(hero)?.style.removeProperty('content-visibility');
    };
    let applied = false, interrupted = false;
    // The reader's next action always wins: it ends the morph and goes through to the page.
    const input = (event: Event) => {
      // Except the second half of a double-click on the card, which was never meant for the page.
      if ((event as MouseEvent).detail > 1 && event.type !== 'wheel') {
        event.preventDefault();
        event.stopPropagation();
      } else if (event.type !== 'click' && !(event as KeyboardEvent).repeat) {
        interrupted = true;
        abortActiveViewTransition(true);
      }
    };
    const events = ['mousedown', 'click', 'dblclick', 'touchstart', 'wheel', 'keydown'];
    runViewTransition(inTransition => {
      if (stopped()) return;
      applied = true;
      clear(from);
      if (!inTransition) return activate();
      flushSync(activate);
      const arrive = () => {
        if (interrupted) return;
        to = side(toDesk);
        // A spine has no level title to send along.
        if (!from.title) delete to.title;
        if (to.hero) name(to, toDesk);
      };
      if (!toDesk || !isLibraryOpen()) return arrive();
      return libraryShown(root, until).then(arrive);
    }, {
      kind: 'desk',
      onStart: () => {
        name(from, !toDesk);
        html.dataset.deskWay = toDesk ? 'back' : 'open';
        for (const type of events) window.addEventListener(type, input, { capture: true, passive: type === 'wheel' || type === 'touchstart' });
      },
      onFinished: () => {
        for (const type of events) window.removeEventListener(type, input, true);
        clear(from);
        clear(to);
        delete html.dataset.deskWay;
        if (applied && toDesk && to.spine && to.hero && !interrupted && !stopped()) putBack(to.hero);
        if (!applied && root.isConnected && !stopped()) activate();
        resolve();
      },
    });
  });
}
