import { useEffect, useRef, useState } from 'react';
import type { ButtonHTMLAttributes, KeyboardEvent, ReactNode } from 'react';

export function IconButton({
  label, className = '', children, ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return <button type="button" className={`icon-button ${className}`} title={label} aria-label={label}
    {...props}>{children}</button>;
}

export function Popover({ label, trigger, children, className = '' }: {
  label: string;
  trigger: ReactNode;
  children: (dismiss: () => void) => ReactNode;
  className?: string;
}) {
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  function dismiss() {
    setOpen(false);
    button.current?.focus();
  }

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (event.target instanceof Node && !root.current?.contains(event.target)) setOpen(false);
    };
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape' && !document.querySelector('dialog[open]')) {
        event.preventDefault();
        setOpen(false);
        button.current?.focus();
      }
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return <div className={`popover ${className}`} ref={root} onBlur={(event) => {
    if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
  }}>
    <button className="icon-button popover-trigger" type="button" ref={button} title={label}
      aria-label={label} aria-expanded={open} onClick={() => setOpen(!open)}>
      {trigger}
    </button>
    {open && <div className="popover-panel" role="group" aria-label={label}>{children(dismiss)}</div>}
  </div>;
}

export function SegmentedTabs<T extends string>({ name, ariaLabel, tabs, active, setTab }: {
  name: string;
  ariaLabel?: string;
  tabs: readonly { id: T; label: string; icon: ReactNode }[];
  active: T;
  setTab: (id: T) => void;
}) {
  const selectFromKeyboard = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    let next: number;
    switch (event.key) {
      case 'ArrowLeft': next = (index - 1 + tabs.length) % tabs.length; break;
      case 'ArrowRight': next = (index + 1) % tabs.length; break;
      case 'Home': next = 0; break;
      case 'End': next = tabs.length - 1; break;
      default: return;
    }
    event.preventDefault();
    const id = tabs[next].id;
    setTab(id);
    document.getElementById(`${name}-tab-${id}`)?.focus();
  };
  return <div className="segments" role="tablist" aria-label={ariaLabel ?? (name === 'navigation' ? 'Navigation' : 'Inspector')}>
    {tabs.map(({ id, label, icon }, index) => (
      <button key={id} type="button" role="tab" id={`${name}-tab-${id}`}
        aria-selected={id === active} aria-controls={id === active ? `${name}-panel` : undefined}
        tabIndex={id === active ? 0 : -1} onClick={() => setTab(id)}
        onKeyDown={(event) => selectFromKeyboard(event, index)}>
        {icon}{label}
      </button>
    ))}
  </div>;
}
