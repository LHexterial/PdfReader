import { annotationColorOptions } from '../../core/pdf/annotationStyles';
import { annotationColorLabel, useI18n } from '../../i18n';
import type { MessageKey } from '../../i18n';
import { platformShortcut } from '../../utils/platformKeys';

const sections: readonly {
  id: 'nav' | 'library' | 'peek' | 'windows' | 'translate' | 'annot';
  titleKey: MessageKey;
  /** No `keys` for a mouse gesture: its label says it. */
  rows: readonly { labelKey: MessageKey; keys?: readonly string[]; alternative?: string }[];
}[] = [
  {
    id: 'nav',
    titleKey: 'shortcuts.sectionNav',
    rows: [
      { labelKey: 'shortcuts.openPdf', keys: ['Ctrl / ⌘', 'O'] },
      { labelKey: 'shortcuts.commandPalette', keys: ['Ctrl / ⌘', 'K'] },
      { labelKey: 'shortcuts.findDoc', keys: ['Ctrl / ⌘', 'F'] },
      { labelKey: 'shortcuts.previousMatch', keys: ['Shift', 'Enter'] },
      { labelKey: 'shortcuts.focusReaderFromSearch', keys: ['Esc'] },
      { labelKey: 'palette.searchEverything', keys: ['Ctrl / ⌘', 'Shift', 'F'] },
      { labelKey: 'shortcuts.search.scopes', keys: ['Tab'] },
      { labelKey: 'shortcuts.search.escalate', keys: ['Ctrl / ⌘ + F', 'Ctrl / ⌘ + F'] },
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
      { labelKey: 'shortcuts.skim', keys: ['Shift', 'S'] },
      { labelKey: 'shortcuts.skimStep', keys: ['Space'], alternative: 'Page Down' },
      { labelKey: 'shortcuts.secondPass', keys: ['Shift', 'H'] },
      { labelKey: 'shortcuts.placeholderDrop', keys: ['M'] },
      { labelKey: 'shortcuts.placeholderGo', keys: ['\''], alternative: 'Shift + \'' },
      { labelKey: 'shortcuts.autoScroll', keys: ['Shift', 'A'] },
      { labelKey: 'shortcuts.autoScrollPause', keys: ['Space'] },
      { labelKey: 'shortcuts.switchTab', keys: ['Alt', '1–9'] },
      { labelKey: 'shortcuts.cycleTabs', keys: ['Alt', '[ / ]'] },
      { labelKey: 'shortcuts.toggleShortcuts', keys: ['?'] },
    ],
  },
  {
    id: 'library',
    titleKey: 'shortcuts.group.library',
    rows: [
      { labelKey: 'shortcuts.library.open', keys: ['L'] },
      { labelKey: 'shortcuts.library.pin', keys: ['P'] },
      { labelKey: 'shortcuts.library.select', keys: ['Space'] },
      { labelKey: 'shortcuts.library.extend', keys: ['Shift', '↑ / ↓'] },
      { labelKey: 'shortcuts.library.selectAll', keys: ['Ctrl / ⌘', 'A'] },
      { labelKey: 'shortcuts.library.tabs', keys: ['[', ']'] },
      { labelKey: 'shortcuts.library.menu', keys: ['Shift', 'F10'] },
    ],
  },
  {
    id: 'peek',
    titleKey: 'shortcuts.sectionPeek',
    rows: [
      { labelKey: 'shortcuts.peekJump', keys: ['Enter'] },
      { labelKey: 'shortcuts.peekPin', keys: ['P'] },
      { labelKey: 'shortcuts.peekOpen', keys: ['Shift', 'Enter'] },
      { labelKey: 'shortcuts.peekOpenBeside', keys: ['Alt', 'Enter'] },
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
      { labelKey: 'shortcuts.saveLayout', keys: ['Ctrl / ⌘', 'Alt', 'S'] },
    ],
  },
  {
    id: 'translate',
    titleKey: 'shortcuts.sectionTranslate',
    rows: [
      { labelKey: 'shortcuts.toggleGloss', keys: ['G'] },
      { labelKey: 'shortcuts.knowWord', keys: ['K'] },
      { labelKey: 'shortcuts.saveWord', keys: ['S'] },
      { labelKey: 'shortcuts.nextContext', keys: ['C'] },
      { labelKey: 'shortcuts.jumpContext', keys: ['J'] },
      { labelKey: 'shortcuts.termEdit', keys: ['E'] },
    ],
  },
  {
    id: 'annot',
    titleKey: 'shortcuts.sectionAnnot',
    rows: [
      { labelKey: 'history.undo', keys: ['Ctrl / ⌘', 'Z'] },
      { labelKey: 'history.redo', keys: ['Ctrl / ⌘', 'Shift', 'Z'] },
      { labelKey: 'shortcuts.selectUnits' },
      { labelKey: 'shortcuts.growSelection', keys: ['Alt', 'Shift', '→ / ←'] },
      { labelKey: 'shortcuts.highlightText', keys: ['1–5'] },
      { labelKey: 'shortcuts.marginNotes', keys: ['N'] },
      { labelKey: 'shortcuts.marginNote', keys: ['N'] },
      { labelKey: 'shortcuts.nextMarginNote', keys: ['Alt', '↓ / ↑'] },
      { labelKey: 'shortcuts.exitOrDismiss', keys: ['Esc'] },
    ],
  },
];

/** The "Shortcuts" pane of the settings dialog. Key caps follow the platform (⌘ / ⌥ on Apple, Ctrl / Alt elsewhere). */
export function ShortcutsContent() {
  const { locale, t } = useI18n();
  return <div className="settings-pane shortcuts-dialog">
    <header className="settings-pane-head">
      <h2 id="shortcuts-title">{t('shortcuts.title')}</h2>
    </header>
    {sections.map(({ id, titleKey, rows }) => <section className="shortcut-section" key={id}>
      <h3>{t(titleKey)}</h3>
      <dl>
        {rows.map(({ labelKey, keys, alternative }) => <div className="shortcut-row" key={labelKey}>
          <dt>{t(labelKey)}</dt>
          <dd>{keys?.map((key, index) => <kbd key={`${key}-${index}`}>{platformShortcut(key)}</kbd>)}
            {alternative && <><span>{t('shortcuts.or')}</span><kbd>{platformShortcut(alternative)}</kbd></>}
          </dd>
        </div>)}
      </dl>
      {id === 'annot' && <ul className="shortcut-palette" aria-label={t('shortcuts.paletteAria')}>
        {annotationColorOptions.map((color, index) => <li key={color} data-color={color}>
          <kbd>{index + 1}</kbd> {annotationColorLabel(locale, color)}
        </li>)}
      </ul>}
    </section>)}
  </div>;
}
