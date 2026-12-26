import { memo, useRef } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';
import { useSlidingIndicator } from '../../utils/slidingIndicator';
import './switchers.css';

// A panel already slides in when opened. Only subsequent tab changes move its content.
export function usePanelTurn(tab: string, hidden?: boolean) {
  const openedOn = useRef<string | undefined>(tab);
  if (hidden) openedOn.current = tab;
  else if (openedOn.current !== tab) openedOn.current = undefined;
  return openedOn.current === undefined || undefined;
}

function selectWithArrowKeys(event: KeyboardEvent<HTMLButtonElement>, index: number) {
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  const buttons = event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>(':scope > button');
  if (!buttons?.length) return;
  let next: number;
  switch (event.key) {
    case 'ArrowLeft': next = (index - 1 + buttons.length) % buttons.length; break;
    case 'ArrowRight': next = (index + 1) % buttons.length; break;
    case 'Home': next = 0; break;
    case 'End': next = buttons.length - 1; break;
    default: return;
  }
  event.preventDefault();
  buttons[next].focus();
  buttons[next].click();
}

/** The one line of a tab row or switcher. It reads the layout only for a new selection or size, not whenever a panel updates. */
const SelectionLine = memo(function SelectionLine({ selection }: { selection: string }) {
  const track = useRef<HTMLElement>(null);
  const line = useSlidingIndicator(track, '[aria-selected="true"], [aria-checked="true"]', selection);
  return <span className="sliding-indicator selection-line" aria-hidden="true" ref={(node) => {
    line.current = node;
    track.current = node && node.parentElement;
  }} />;
});

export function IndexTabs<T extends string>({ name, ariaLabel, tabs, active, setTab }: {
  name: string;
  ariaLabel: string;
  tabs: readonly { id: T; label: string; icon?: ReactNode; iconFallback?: boolean; badge?: ReactNode }[];
  active: T;
  setTab: (id: T) => void;
}) {
  return <div className="index-tabs" role="tablist" aria-label={ariaLabel}>
    {tabs.map(({ id, label, icon, iconFallback, badge }, index) => (
      <button key={id} type="button" className="index-tab" role="tab" id={`${name}-tab-${id}`}
        data-icon-fallback={iconFallback || undefined} data-tip={iconFallback ? label : undefined}
        aria-label={iconFallback ? label : undefined}
        aria-selected={id === active} aria-controls={id === active ? `${name}-panel` : undefined}
        tabIndex={id === active ? 0 : -1} onClick={() => setTab(id)}
        onKeyDown={(event) => selectWithArrowKeys(event, index)}>
        {icon}<span className="index-tab-label">{label}</span>{badge}
      </button>
    ))}
    <SelectionLine selection={active} />
  </div>;
}

export function TextSwitcher<T extends string>({ name, ariaLabel, options, active, setMode }: {
  name: string;
  ariaLabel: string;
  options: readonly { id: T; label: string }[];
  active: T;
  setMode: (id: T) => void;
}) {
  return <div className="text-switcher" role="radiogroup" aria-label={ariaLabel}>
    {options.map(({ id, label }, index) => (
      <button key={id} type="button" role="radio" id={`${name}-${id}`} aria-checked={id === active}
        tabIndex={id === active ? 0 : -1} onClick={() => setMode(id)}
        onKeyDown={(event) => selectWithArrowKeys(event, index)}>{label}</button>
    ))}
    <SelectionLine selection={active} />
  </div>;
}
