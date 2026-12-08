import { useRef } from 'react';
import { Keyboard, X } from 'lucide-react';
import { annotationColorOptions } from '../../core/pdf/annotationStyles';
import { annotationColorLabel, useI18n } from '../../i18n';
import type { MessageKey } from '../../i18n';
import { shortcutsDialogId } from '../../utils/shortcuts';
import { IconButton, onDialogBackdropClick } from './controls';
import { useModalDialog } from '../../utils/presence';

const sections: readonly {
  id: 'nav' | 'peek' | 'windows' | 'translate' | 'annot';
  titleKey: MessageKey;
  rows: readonly { labelKey: MessageKey; keys: readonly string[]; alternative?: string }[];
}[] = [
  {
    id: 'nav',
    titleKey: 'shortcuts.sectionNav',
    rows: [
      { labelKey: 'shortcuts.openPdf', keys: ['Ctrl / ⌘', 'O'] },
      { labelKey: 'shortcuts.findDoc', keys: ['Ctrl / ⌘', 'F'] },
      { labelKey: 'shortcuts.previousMatch', keys: ['Shift', 'Enter'] },
      { labelKey: 'shortcuts.focusReaderFromSearch', keys: ['Esc'] },
      { labelKey: 'shortcuts.focusPageInput', keys: ['Ctrl / ⌘', 'G'] },
      { labelKey: 'shortcuts.toggleNavigation', keys: ['Ctrl / ⌘', '\\'] },
      { labelKey: 'shortcuts.toggleInspector', keys: ['Ctrl / ⌘', 'Shift', '\\'] },
      { labelKey: 'shortcuts.prevNextPage', keys: ['[', ']'] },
      { labelKey: 'shortcuts.historyBackForward', keys: ['Alt', '← / →'] },
      { labelKey: 'shortcuts.toggleBookmark', keys: ['B'] },
      { labelKey: 'shortcuts.zoomInOut', keys: ['Ctrl / ⌘', '+ / −'], alternative: '+ / −' },
      { labelKey: 'shortcuts.resetZoom', keys: ['Ctrl / ⌘', '0'], alternative: '0' },
      { labelKey: 'topbar.fitWidth', keys: ['W'] },
      { labelKey: 'topbar.fitPage', keys: ['F'] },
      { labelKey: 'topbar.fitColumn', keys: ['Shift', 'W'] },
      { labelKey: 'topbar.rotateCw', keys: ['R'] },
      { labelKey: 'shortcuts.focusMode', keys: ['Shift', 'F'] },
      { labelKey: 'shortcuts.toggleLamp', keys: ['L'] },
      { labelKey: 'shortcuts.toggleRuler', keys: ['Shift', 'L'] },
      { labelKey: 'shortcuts.autoScroll', keys: ['Shift', 'A'] },
      { labelKey: 'shortcuts.autoScrollPause', keys: ['Space'] },
      { labelKey: 'shortcuts.switchTab', keys: ['Alt', '1–9'] },
      { labelKey: 'shortcuts.cycleTabs', keys: ['Alt', '[ / ]'] },
      { labelKey: 'shortcuts.toggleShortcuts', keys: ['?'] },
    ],
  },
  {
    id: 'peek',
    titleKey: 'shortcuts.sectionPeek',
    rows: [
      { labelKey: 'shortcuts.peekJump', keys: ['Enter'] },
      { labelKey: 'shortcuts.peekPin', keys: ['P'] },
      { labelKey: 'shortcuts.peekClose', keys: ['Esc'] },
    ],
  },
  {
    id: 'windows',
    titleKey: 'shortcuts.sectionWindows',
    rows: [
      { labelKey: 'windows.splitVertical', keys: ['Alt + W', 'V'] },
      { labelKey: 'windows.splitHorizontal', keys: ['Alt + W', 'S'] },
      { labelKey: 'shortcuts.moveWindowFocus', keys: ['Alt + W', 'H / J / K / L'] },
      { labelKey: 'shortcuts.cycleWindows', keys: ['Alt + W', 'W'], alternative: 'Shift + W' },
      { labelKey: 'windows.closeWindow', keys: ['Alt + W', 'C'] },
      { labelKey: 'windows.onlyWindow', keys: ['Alt + W', 'O'] },
      { labelKey: 'windows.equalize', keys: ['Alt + W', '='] },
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
      { labelKey: 'history.undo', keys: ['Ctrl / ⌘', 'Z'] },
      { labelKey: 'history.redo', keys: ['Ctrl / ⌘', 'Shift', 'Z'] },
      { labelKey: 'shortcuts.highlightText', keys: ['1–5'] },
      { labelKey: 'shortcuts.exitOrDismiss', keys: ['Esc'] },
    ],
  },
];

export function ShortcutsModal({ onClose }: { onClose: () => void }) {
  const { locale, t } = useI18n();
  const dialog = useRef<HTMLDialogElement>(null);
  useModalDialog(dialog);

  return <dialog ref={dialog} id={shortcutsDialogId} className="password-dialog shortcuts-dialog"
    aria-labelledby="shortcuts-title" onClick={(event) => onDialogBackdropClick(event, onClose)}
    onCancel={(event) => { event.preventDefault(); onClose(); }}>
    <header className="shortcuts-head">
      <span className="panel-icon" aria-hidden="true"><Keyboard /></span>
      <IconButton label={t('shortcuts.close')} onClick={onClose} autoFocus><X /></IconButton>
      <h2 id="shortcuts-title">{t('shortcuts.title')}</h2>
    </header>
    {sections.map(({ id, titleKey, rows }) => <section className="shortcut-section" key={id}>
      <h3>{t(titleKey)}</h3>
      <dl>
        {rows.map(({ labelKey, keys, alternative }) => <div className="shortcut-row" key={labelKey}>
          <dt>{t(labelKey)}</dt>
          <dd>{keys.map((key) => <kbd key={key}>{key}</kbd>)}
            {alternative && <><span>{t('shortcuts.or')}</span><kbd>{alternative}</kbd></>}
          </dd>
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
