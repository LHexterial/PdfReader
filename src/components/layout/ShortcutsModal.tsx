import { useLayoutEffect, useRef } from 'react';
import { Keyboard, X } from 'lucide-react';
import { annotationColorOptions } from '../../core/pdf/annotationStyles';
import { annotationColorLabel, useI18n } from '../../i18n';
import type { MessageKey } from '../../i18n';
import { shortcutsDialogId } from '../../utils/shortcuts';
import { IconButton } from './controls';

const sections: readonly {
  id: 'nav' | 'translate' | 'annot';
  titleKey: MessageKey;
  rows: readonly { labelKey: MessageKey; keys: readonly string[] }[];
}[] = [
  {
    id: 'nav',
    titleKey: 'shortcuts.sectionNav',
    rows: [
      { labelKey: 'shortcuts.openPdf', keys: ['Ctrl / ⌘', 'O'] },
      { labelKey: 'shortcuts.findDoc', keys: ['Ctrl / ⌘', 'F'] },
      { labelKey: 'shortcuts.prevNextPage', keys: ['[', ']'] },
      { labelKey: 'shortcuts.historyBackForward', keys: ['Alt', '← / →'] },
      { labelKey: 'shortcuts.toggleBookmark', keys: ['B'] },
      { labelKey: 'shortcuts.zoomInOut', keys: ['+ / =', '−'] },
      { labelKey: 'shortcuts.resetZoom', keys: ['0'] },
      { labelKey: 'shortcuts.switchTab', keys: ['Alt', '1–9'] },
      { labelKey: 'shortcuts.toggleShortcuts', keys: ['?'] },
    ],
  },
  {
    id: 'translate',
    titleKey: 'shortcuts.sectionTranslate',
    rows: [
      { labelKey: 'shortcuts.toggleGloss', keys: ['G'] },
    ],
  },
  {
    id: 'annot',
    titleKey: 'shortcuts.sectionAnnot',
    rows: [
      { labelKey: 'shortcuts.highlightText', keys: ['1–5'] },
      { labelKey: 'shortcuts.exitOrDismiss', keys: ['Esc'] },
    ],
  },
];

export function ShortcutsModal({ onClose }: { onClose: () => void }) {
  const { locale, t } = useI18n();
  const dialog = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const node = dialog.current!;
    node.showModal();
    return () => node.close();
  }, []);

  return <dialog ref={dialog} id={shortcutsDialogId} className="password-dialog shortcuts-dialog"
    aria-labelledby="shortcuts-title" onCancel={(event) => { event.preventDefault(); onClose(); }}>
    <header className="shortcuts-head">
      <span className="panel-icon" aria-hidden="true"><Keyboard /></span>
      <IconButton label={t('shortcuts.close')} onClick={onClose} autoFocus><X /></IconButton>
      <h2 id="shortcuts-title">{t('shortcuts.title')}</h2>
    </header>
    {sections.map(({ id, titleKey, rows }) => <section className="shortcut-section" key={id}>
      <h3>{t(titleKey)}</h3>
      <dl>
        {rows.map(({ labelKey, keys }) => <div className="shortcut-row" key={labelKey}>
          <dt>{t(labelKey)}</dt>
          <dd>{keys.map((key) => <kbd key={key}>{key}</kbd>)}</dd>
        </div>)}
      </dl>
      {id === 'annot' && <ul className="shortcut-palette" aria-label={t('shortcuts.paletteAria')}>
        {annotationColorOptions.map((color, index) => <li key={color} data-color={color}>
          <kbd>{index + 1}</kbd> {annotationColorLabel(locale, color)}
        </li>)}
      </ul>}
    </section>)}
  </dialog>;
}
