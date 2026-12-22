import { useRef } from 'react';
import { useI18n } from '../../i18n';
import type { PdfDocumentMeta } from '../../types';
import { NotOnDevice } from '../icons/library';
import { LibraryCardDrop } from '../library/LibraryCardDrop';
import '../layout/layouts.css';

/** Phase 29 W4 · a restored pane without its document: the file isn't here (drop it), or it needs the reader to open it. */
export default function MissingPane({ meta, missing, onOpen }: { meta: PdfDocumentMeta; missing: boolean; onOpen(): void }) {
  const { t } = useI18n();
  const root = useRef<HTMLDivElement>(null);
  return <div ref={root} className="viewer-wait missing-pane scroll-area">
    <div className="missing-pane-card">
      <NotOnDevice aria-hidden="true" />
      <h3>{meta.name || t('library.filter.notHere')}</h3>
      {missing && <p>{t('library.notHere')}</p>}
      <button type="button" className="button secondary" onClick={() => missing
        ? root.current!.querySelector<HTMLInputElement>('input[type="file"]')!.click() : onOpen()}>
        {t(missing ? 'library.menu.openFile' : 'library.menu.open')}</button>
    </div>
    {missing && <LibraryCardDrop meta={meta} onReattached={onOpen} />}
  </div>;
}
