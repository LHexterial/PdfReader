import { useLayoutEffect, useRef } from 'react';
import { Keyboard, X } from 'lucide-react';
import { annotationColorOptions, annotationColors } from '../../core/pdf/annotationStyles';
import { shortcutsDialogId } from '../../utils/shortcuts';
import { IconButton } from './controls';

const sections = [
  {
    title: 'Navigation & view',
    rows: [
      { label: 'Open a local PDF', keys: ['Ctrl / ⌘', 'O'] },
      { label: 'Find in document', keys: ['Ctrl / ⌘', 'F'] },
      { label: 'Previous / next page', keys: ['[', ']'] },
      { label: 'Zoom in / out', keys: ['+ / =', '−'] },
      { label: 'Reset zoom to 100%', keys: ['0'] },
      { label: 'Toggle keyboard shortcuts', keys: ['?'] },
    ],
  },
  {
    title: 'Translation & vocabulary',
    rows: [
      { label: 'Toggle inline word gloss', keys: ['G'] },
    ],
  },
  {
    title: 'Annotations',
    rows: [
      { label: 'Highlight selected text', keys: ['1–5'] },
      { label: 'Exit placement or dismiss', keys: ['Esc'] },
    ],
  },
];

export function ShortcutsModal({ onClose }: { onClose: () => void }) {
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
      <IconButton label="Close keyboard shortcuts" onClick={onClose} autoFocus><X /></IconButton>
      <h2 id="shortcuts-title">Keyboard shortcuts</h2>
    </header>
    {sections.map(({ title, rows }) => <section className="shortcut-section" key={title}>
      <h3>{title}</h3>
      <dl>
        {rows.map(({ label, keys }) => <div className="shortcut-row" key={label}>
          <dt>{label}</dt>
          <dd>{keys.map((key) => <kbd key={key}>{key}</kbd>)}</dd>
        </div>)}
      </dl>
      {title === 'Annotations' && <ul className="shortcut-palette" aria-label="Highlight colors by key">
        {annotationColorOptions.map((color, index) => <li key={color} data-color={color}>
          <kbd>{index + 1}</kbd> {annotationColors[color].label}
        </li>)}
      </ul>}
    </section>)}
  </dialog>;
}
