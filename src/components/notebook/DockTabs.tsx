import { useLayoutEffect, useRef, useState, type SyntheticEvent } from 'react';
import { active } from '../../core/notebook/model';
import { book, notebookFor, showPage, showSheet } from '../../core/notebook/storage';
import { useI18n } from '../../i18n';
import { useReaderActions } from '../../store/useReaderStore';
import { Commonplace } from '../icons/commonplace';
import { StudySheet } from '../icons/sheet';
import { sheetLabels } from '../sheet/labels';
import { words } from './labels';

export const dockPanel = { id: 'dock-panel', role: 'tabpanel', 'aria-labelledby': 'dock-tab-selected' };

/** A tab too narrow for its label shows it as a tooltip instead. Capturing, so the tooltip host already finds it. */
function tip({ currentTarget: tab }: SyntheticEvent<HTMLElement>) {
  if (tab.querySelector('span')!.offsetWidth) delete tab.dataset.tip;
  else tab.dataset.tip = tab.ariaLabel!;
}

let lastPage = '';
/** Set while one pane takes the other's place, so nothing slides and focus stays on the tabs. */
let swapping = false;

/** From the sheet to a notebook page, as its tab would. */
export function turnTo(pageId: string) {
  swapping = true;
  showPage(pageId);
}

/** The dock's two tabs. `pageId` when the notebook is in front. */
export function DockTabs({ documentId, pageId }: { documentId: string; pageId?: string }) {
  const { locale } = useI18n();
  const copy = words[locale];
  const reader = useReaderActions();
  const root = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);

  useLayoutEffect(() => {
    if (!swapping) return;
    swapping = false;
    root.current!.closest('section')!.dataset.swap = '';
    root.current!.querySelector<HTMLElement>('[aria-selected="true"]')!.focus();
  }, []);

  async function swap() {
    if (pageId) {
      lastPage = pageId;
      swapping = true;
      return showSheet(documentId);
    }
    try {
      const last = book.getSnapshot().pages.find(p => p.id === lastPage && active(p) && (!p.documentId || p.documentId === documentId));
      const name = reader.getReaderState().tabs.find(tab => tab.documentId === documentId)?.docMeta.name ?? '';
      const { id } = last ?? await notebookFor(documentId, copy.page + name.replace(/\.pdf$/i, ''));
      // The reader may have closed the dock meanwhile.
      if (!root.current) return;
      turnTo(id);
    } catch { setFailed(true); }
  }

  return <div className="dock-tabs" role="tablist" ref={root} onKeyDown={e => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    e.stopPropagation();
    void swap();
  }}>
    {[
      { on: !pageId, label: sheetLabels[locale].name, Icon: StudySheet },
      { on: !!pageId, label: failed ? copy.failed : copy.book, Icon: Commonplace },
    ].map(({ on, label, Icon }) => <button key={label} type="button" role="tab" className="dock-tab" aria-label={label} aria-selected={on}
      onPointerOverCapture={tip} onFocusCapture={tip}
      id={on ? dockPanel['aria-labelledby'] : undefined} aria-controls={on ? dockPanel.id : undefined} tabIndex={on ? 0 : -1}
      onClick={() => { if (!on) void swap(); }}><Icon aria-hidden="true" /><span>{label}</span></button>)}
  </div>;
}
