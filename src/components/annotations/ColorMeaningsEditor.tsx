import { useEffect, useId, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { annotationColorOptions } from '../../core/pdf/annotationStyles';
import { COLOR_MEANING_MAX_LENGTH } from '../../core/storage/colorMeanings';
import { annotationColorLabel, useI18n } from '../../i18n';
import type { MessageKey } from '../../i18n';
import { saveColorMeanings, takeMeaningsFocus, useColorMeanings } from '../../store/meaningsView';
import type { AnnotationColor } from '../../types';
import art from '../ornaments/art/spot-color-meanings.svg?raw';
import { Ornament } from '../ornaments/Ornament';
import '../ornaments/ornaments.css';
import './meanings.css';

const suggestions: readonly MessageKey[] = [
  'meanings.suggestion1', 'meanings.suggestion2', 'meanings.suggestion3', 'meanings.suggestion4', 'meanings.suggestion5',
];

/**
 * Phase 28 W5 · names for the five colours, in Settings › Papers and in place inside the colour menus. A valid name
 * is saved as it's typed. A refused one shows why, and the colour keeps the name it had before the edit.
 */
export default function ColorMeaningsEditor({ settings = false, children }: { settings?: boolean; children?: ReactNode }) {
  const { locale, t } = useI18n();
  const meanings = useColorMeanings();
  const [drafts, setDrafts] = useState<Partial<Record<AnnotationColor, string>>>({});
  const before = useRef<string>(undefined);
  const root = useRef<HTMLDivElement>(null);
  const id = useId();

  useEffect(() => {
    // A frame later: a dialog that opens in the same moment takes the focus for itself first.
    const frame = requestAnimationFrame(() => {
      if (settings && !takeMeaningsFocus()) return;
      root.current?.scrollIntoView?.({ block: 'nearest' });
      root.current?.querySelector('input')?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [settings]);

  const label = (color: AnnotationColor) => annotationColorLabel(locale, color);
  function problem(color: AnnotationColor, text: string) {
    const name = text.trim();
    if ([...name].length > COLOR_MEANING_MAX_LENGTH) return t('meanings.tooLong');
    const key = name.toLocaleLowerCase();
    const other = name && annotationColorOptions.find((option) => option !== color && meanings[option]?.toLocaleLowerCase() === key);
    return other ? t('meanings.duplicate', { color: label(other) }) : undefined;
  }
  function save(color: AnnotationColor, text: string) {
    const name = problem(color, text) ? before.current : text.trim() || undefined;
    if (name !== meanings[color]) void saveColorMeanings({ ...meanings, [color]: name });
  }

  const empty = annotationColorOptions.every((color) => !meanings[color]);
  return <div className="meanings-editor" ref={root} data-popover={!settings || undefined}>
    {settings ? <h3 id={id}>{t('meanings.title')}</h3> : <div className="popover-heading" id={id}>{t('meanings.title')}</div>}
    <p className="meanings-description">{t('meanings.description')}</p>
    <ul className="meanings-list" aria-labelledby={id}>
      {annotationColorOptions.map((color, index) => {
        const text = drafts[color] ?? meanings[color] ?? '';
        const hint = problem(color, text);
        return <li className="meaning-row" key={color}>
          <span className="annotation-color-dot" data-color={color} aria-hidden="true" />
          <span className="meaning-field">
            <input type="text" value={text} placeholder={t('meanings.placeholder')} autoComplete="off" spellCheck={false}
              aria-label={t('meanings.fieldAria', { color: label(color) })}
              aria-invalid={hint ? true : undefined} aria-describedby={hint ? `${id}-${color}` : undefined}
              onFocus={() => { before.current = meanings[color]; }}
              onChange={(event) => {
                const { value } = event.target;
                setDrafts({ ...drafts, [color]: value });
                // An input method's half-typed text isn't a name yet.
                if (!(event.nativeEvent as InputEvent).isComposing) save(color, value);
              }}
              onCompositionEnd={(event) => save(color, event.currentTarget.value)}
              onBlur={() => {
                if (hint) return;
                const { [color]: _, ...rest } = drafts;
                setDrafts(rest);
              }} />
            {hint && <span className="meaning-hint" id={`${id}-${color}`} role="status">{hint}</span>}
          </span>
          <kbd aria-hidden="true">{index + 1}</kbd>
        </li>;
      })}
    </ul>
    {children}
    {/* Last, so that nothing below moves when the first name takes its place. */}
    {empty && <div className="meanings-suggest">
      <Ornament svg={art} name="spot-color-meanings" still />
      <button type="button" onClick={() => {
        setDrafts({});
        root.current?.querySelector('input')?.focus({ preventScroll: true });
        before.current = t(suggestions[0]);
        void saveColorMeanings(Object.fromEntries(annotationColorOptions.map((color, index) => [color, t(suggestions[index])])));
      }}>{t('meanings.suggest')}</button>
    </div>}
  </div>;
}
