import { panelSize } from '../../utils/positioning';
import { Search, X } from 'lucide-react';
import { useCallback, useId, useLayoutEffect, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { useI18n } from '../../i18n';
import { shallowEqual, useReaderActions, useReaderSelector } from '../../store/useReaderStore';
import { listLeaves } from '../../store/windowTree';
import { usePresenceClosing } from '../../utils/presence';
import { MiddleEllipsisText } from './MiddleEllipsisText';
import { EmptyBuffersIllustration, EmptyState } from '../icons/EmptyIllustrations';
import { DISMISS_POPOVERS_EVENT, IconButton } from './controls';
import { useShellCommands } from './shellActions';
import './BufferListPopover.css';

function visibleAnchor(anchor: HTMLElement | null) {
  return anchor?.isConnected && !anchor.closest('[hidden], [inert]') && anchor.checkVisibility?.() !== false ? anchor : null;
}

export default function BufferListPopover({ anchor, onClose, openPicker }: {
  anchor: HTMLElement | null; onClose: () => void; openPicker: () => void;
}) {
  const { t } = useI18n();
  const closing = usePresenceClosing();
  const commands = useShellCommands();
  const { switchTab, closeTab } = useReaderActions();
  const { tabs, activeTabId, deskOpen } = useReaderSelector(({ state }) => ({
    tabs: state.tabs, activeTabId: state.activeTabId, deskOpen: state.deskOpen,
  }), shallowEqual);
  const otherWindowTabs = useReaderSelector(({ state }) => state.deskOpen ? []
    : listLeaves(state.windowTree).filter(({ id }) => id !== state.activeWindowId).map(({ tabId }) => tabId), shallowEqual);
  const panel = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const listId = useId();
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(() => Math.max(0, tabs.findIndex(({ tabId }) => tabId === activeTabId)));
  const term = query.trim().toLocaleLowerCase();
  const matches = tabs.filter(({ docMeta }) => docMeta.name.toLocaleLowerCase().includes(term));
  const current = Math.min(selectedIndex, matches.length - 1);
  const selected = matches[current];
  const optionId = (index: number) => `${listId}-option-${index}`;

  const dismiss = useCallback(() => {
    const fallback = panel.current?.parentElement?.querySelector<HTMLElement>('.more-menu .popover-trigger, .focus-restore-btn');
    (visibleAnchor(anchor) ?? fallback)?.focus({ preventScroll: true });
    onClose();
  }, [anchor, onClose]);

  useLayoutEffect(() => {
    const node = panel.current;
    if (!node || closing) return;
    const viewport = window.visualViewport;
    const position = () => {
      const width = viewport?.width ?? window.innerWidth;
      const height = viewport?.height ?? window.innerHeight;
      const insetX = Math.min(8, width / 2);
      const insetY = Math.min(8, height / 2);
      const left = (viewport?.offsetLeft ?? 0) + insetX;
      const top = (viewport?.offsetTop ?? 0) + insetY;
      const right = left + width - 2 * insetX;
      const bottom = top + height - 2 * insetY;
      node.style.maxWidth = `${right - left}px`;
      node.style.setProperty('--buffer-viewport-height', `${bottom - top}px`);
      const { width: panelWidth, height: panelHeight } = panelSize(node);
      const rect = visibleAnchor(anchor)?.getBoundingClientRect();
      const beside = rect && anchor?.closest('.sidebar-rail');
      const chromeBottom = node.parentElement?.querySelector('.reader-chrome')?.getBoundingClientRect().bottom ?? top;
      const x = beside ? rect.right + 8 : (rect?.right ?? right) - panelWidth;
      const y = beside ? rect.top : (rect?.bottom ?? chromeBottom) + 8;
      node.style.left = `${Math.max(left, Math.min(x, right - panelWidth))}px`;
      node.style.top = `${Math.max(top, Math.min(y, bottom - panelHeight))}px`;
    };
    position();
    input.current?.focus({ preventScroll: true });
    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(position);
    observer?.observe(node);
    if (anchor) observer?.observe(anchor);
    window.addEventListener('resize', position);
    viewport?.addEventListener('resize', position);
    viewport?.addEventListener('scroll', position);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', position);
      viewport?.removeEventListener('resize', position);
      viewport?.removeEventListener('scroll', position);
    };
  }, [anchor, closing]);

  useLayoutEffect(() => {
    if (closing) return;
    // The rail and overflow buttons toggle the list. The More trigger only anchors it.
    const trigger = anchor?.getAttribute('aria-haspopup') === 'dialog' ? anchor : null;
    function outside(event: MouseEvent) {
      if (event.target instanceof Node && !panel.current?.contains(event.target) && !trigger?.contains(event.target)) dismiss();
    }
    function escape(event: globalThis.KeyboardEvent) {
      if (event.key !== 'Escape' || event.isComposing || event.defaultPrevented || document.querySelector('dialog[open]')) return;
      event.preventDefault();
      event.stopPropagation();
      dismiss();
    }
    document.addEventListener('click', outside, true);
    document.addEventListener('pointerdown', outside, true);
    window.addEventListener(DISMISS_POPOVERS_EVENT, onClose);
    window.addEventListener('keydown', escape, true);
    return () => {
      document.removeEventListener('click', outside, true);
      document.removeEventListener('pointerdown', outside, true);
      window.removeEventListener(DISMISS_POPOVERS_EVENT, onClose);
      window.removeEventListener('keydown', escape, true);
    };
  }, [anchor, dismiss, closing, onClose]);

  useLayoutEffect(() => {
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView?.({ block: 'nearest' });
  }, [current, selected?.tabId]);

  function activate(tabId: string) {
    const documentId = matches.find((tab) => tab.tabId === tabId)?.documentId;
    if (deskOpen && documentId && commands?.switchDeskTab) commands.switchDeskTab(tabId, documentId);
    else void switchTab(tabId);
    dismiss();
  }

  function remove(tabId: string, index: number) {
    if (matches.length === 1) input.current?.focus({ preventScroll: true });
    closeTab(tabId);
    setSelectedIndex(Math.max(0, current - Number(index < current || current === matches.length - 1)));
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.nativeEvent.isComposing || !selected) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      const delta = event.key === 'ArrowDown' ? 1 : -1;
      setSelectedIndex((current + delta + matches.length) % matches.length);
      if (event.target instanceof HTMLButtonElement) list.current?.focus({ preventScroll: true });
    } else if (event.key === 'Enter' && !(event.target instanceof HTMLButtonElement)) {
      activate(selected.tabId);
    } else if ((event.key === 'Delete' && (!query || (event.target instanceof Node && list.current?.contains(event.target))))
      || (event.key === 'Backspace' && event.altKey)) {
      if (event.target instanceof HTMLButtonElement) list.current?.focus({ preventScroll: true });
      remove(selected.tabId, current);
    } else return;
    event.preventDefault();
  }

  return <div className="buffer-list-popover shell-menu float-rise" ref={panel} role="dialog" aria-label={t('buffers.openList')}
    onKeyDown={onKeyDown}>
    <div className="buffer-filter">
      <Search aria-hidden="true" />
      <input ref={input} type="search" aria-label={t('buffers.filter')} placeholder={t('buffers.filter')}
        aria-controls={listId} aria-activedescendant={selected ? optionId(current) : undefined}
        value={query} onChange={(event) => {
          setQuery(event.target.value);
          setSelectedIndex(0);
        }} />
    </div>
    <div className="float-scroll scroll-area" hidden={!matches.length} ref={list} role="listbox" id={listId} tabIndex={0} aria-label={t('tabs.barLabel')}
      aria-activedescendant={selected ? optionId(current) : undefined}>
      {matches.map(({ tabId, docMeta, currentPage }, index) => {
        const active = !deskOpen && tabId === activeTabId;
        const subtitle = t('welcome.pageOf', { page: currentPage, total: docMeta.numPages })
          + (otherWindowTabs.includes(tabId) ? ` · ${t('buffers.inOtherWindow')}` : '');
        const progress = currentPage / Math.max(1, docMeta.numPages);
        return <div key={tabId} className="buffer-row" role="presentation" data-selected={index === current || undefined}>
          <div className="buffer-option" id={optionId(index)} role="option" aria-selected={index === current}
            aria-label={`${docMeta.name}, ${subtitle}`} aria-current={active || undefined}
            data-current={active || undefined} data-tip={docMeta.name} onClick={() => activate(tabId)}>
            <span className="buffer-thumb" aria-hidden="true"><i /><i /><i /></span>
            <span className="buffer-option-copy">
              <strong><MiddleEllipsisText name={docMeta.name} /></strong>
              <small>{subtitle}</small>
              <span className="buffer-progress" aria-hidden="true"><i style={{ transform: `scaleX(${progress})` }} /></span>
            </span>
          </div>
          <IconButton className="buffer-close" label={t('tabs.closeTab', { name: docMeta.name })} onClick={() => {
            input.current?.focus({ preventScroll: true });
            remove(tabId, index);
          }}><X aria-hidden="true" /></IconButton>
        </div>;
      })}
    </div>
    {matches.length === 0 && <div className="float-scroll buffer-empty scroll-area">
      <EmptyState illustration={<EmptyBuffersIllustration />}
        title={t(tabs.length ? 'buffers.noMatchesTitle' : 'buffers.emptyTitle')}
        body={<span role="status">{t(tabs.length ? 'buffers.noMatches' : 'buffers.empty')}</span>}
        actions={<button type="button" className="button secondary" onClick={() => {
          if (tabs.length) {
            setQuery('');
            setSelectedIndex(0);
            input.current?.focus();
          } else {
            dismiss();
            openPicker();
          }
        }}>{t(tabs.length ? 'buffers.clearFilter' : 'welcome.openPdf')}</button>} />
    </div>}
  </div>;
}
