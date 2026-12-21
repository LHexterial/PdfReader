import { platformShortcut } from '../../utils/platformKeys';
import { panelSize } from '../../utils/positioning';
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { ComponentPropsWithRef, InputHTMLAttributes, KeyboardEvent, MouseEvent, ReactNode, RefObject } from 'react';
import { createPortal } from 'react-dom';
import { Check, Copy, Eye, EyeOff } from 'lucide-react';
import { useI18n } from '../../i18n';
import { PresenceFrame, usePresence } from '../../utils/presence';

export function IconButton({
  label, shortcutHint, 'aria-keyshortcuts': ariaKeys, className = '', children, ...props
}: ComponentPropsWithRef<'button'> & { label: string; shortcutHint?: string }) {
  const keys = shortcutHint && platformShortcut(shortcutHint);
  const shortcut = keys?.replaceAll(' ', '').replace('Ctrl', 'Control').replace('⌘', 'Meta')
    .replace('⌥', 'Alt').replace('−', '-').replace('Esc', 'Escape').replace('←', 'ArrowLeft').replace('→', 'ArrowRight');
  return <button type="button" className={`icon-button ${className}`}
    data-tip={label} data-tip-keys={keys} aria-keyshortcuts={ariaKeys ?? shortcut} aria-label={label}
    {...props}>{children}</button>;
}

export function MenuSwitch({ on }: { on?: boolean }) {
  return <span className="menu-switch" data-on={on || undefined} aria-hidden="true" />;
}

export function MenuCheckSlot({ selected }: { selected?: boolean }) {
  return <span className="menu-check-slot" aria-hidden="true">
    {selected && <Check className="menu-check" />}
  </span>;
}

/** How long a copy button shows its check mark after a successful copy. */
export const COPY_CONFIRM_MS = 1200;

/** `copied` turns true for COPY_CONFIRM_MS after `confirm()`; text feedback stays with the caller's status line. */
export function useCopyConfirmation() {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const confirm = useCallback(() => {
    clearTimeout(timer.current);
    setCopied(true);
    timer.current = setTimeout(() => setCopied(false), COPY_CONFIRM_MS);
  }, []);
  return [copied, confirm] as const;
}

/** The copy glyph (or `icon`), cross-fading to a check mark while `copied` is true. */
export function CopyStateIcon({ copied, icon = <Copy /> }: { copied: boolean; icon?: ReactNode }) {
  return <span className="copy-state-icon" data-copied={copied || undefined} aria-hidden="true">{icon}<Check /></span>;
}

export function onDialogBackdropClick(event: MouseEvent<HTMLDialogElement>, close: () => void) {
  if (event.target !== event.currentTarget) return;
  const { top, right, bottom, left } = event.currentTarget.getBoundingClientRect();
  if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) close();
}

export function SecretInput({ label, className = '', ...props }:
  Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'id' | 'className'> & { label: string; className?: string }) {
  const { t } = useI18n();
  const id = useId();
  const [visible, setVisible] = useState(false);
  return <div className={`secret-field ${className}`}>
    <label htmlFor={id}>{label}</label>
    <div className="secret-input">
      <input id={id} type={visible ? 'text' : 'password'} autoComplete="off" {...props} />
      <IconButton label={t(visible ? 'app.hideSecret' : 'app.showSecret', { field: label })}
        aria-controls={id} disabled={props.disabled} onClick={() => setVisible(!visible)}>
        {visible ? <EyeOff /> : <Eye />}
      </IconButton>
    </div>
  </div>;
}

const popoverControls = 'button:not(:disabled), input:not(:disabled), a[href], [tabindex]:not([tabindex="-1"])';

export const DISMISS_POPOVERS_EVENT = 'lexipdf:dismiss-popovers';

export function dismissPopovers(exceptId?: string) {
  window.dispatchEvent(new CustomEvent(DISMISS_POPOVERS_EVENT, { detail: { exceptId } }));
}

export function useBottomScrollShade(ref: RefObject<HTMLElement | null>, mounted: boolean) {
  useLayoutEffect(() => {
    const content = ref.current;
    if (!mounted || !content) return;
    const update = () => {
      const { scrollTop, scrollHeight, clientHeight } = content;
      const overflow = scrollHeight - clientHeight;
      content.toggleAttribute('data-overflow-bottom', overflow > 0 && (scrollTop <= 0 || overflow - scrollTop > 1));
    };
    const resize = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(update);
    const observe = () => {
      resize?.disconnect();
      resize?.observe(content);
      for (const child of content.children) resize?.observe(child);
      update();
    };
    const children = new MutationObserver(observe);
    children.observe(content, { childList: true });
    observe();
    content.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    return () => {
      resize?.disconnect();
      children.disconnect();
      content.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, [mounted, ref]);
}

export function Popover({ label, trigger, children, className = '', align = 'end' }: {
  label: string;
  trigger: ReactNode;
  children: (dismiss: () => void, getTrigger: () => HTMLButtonElement | null, context: { id: string; open: boolean }) => ReactNode;
  className?: string;
  align?: 'start' | 'end';
}) {
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const id = useId();
  const [open, setOpen] = useState(false);
  useLayoutEffect(() => {
    if (!open) return;
    const onDismiss = (event: Event) => {
      if ((event as CustomEvent<{ exceptId?: string }>).detail?.exceptId !== id) setOpen(false);
    };
    window.addEventListener(DISMISS_POPOVERS_EVENT, onDismiss);
    dismissPopovers(id);
    return () => window.removeEventListener(DISMISS_POPOVERS_EVENT, onDismiss);
  }, [id, open]);

  function dismiss() {
    setOpen(false);
    button.current?.focus({ preventScroll: true });
  }

  function owns(target: EventTarget | null) {
    return target instanceof Element && target.closest<HTMLElement>('[data-popover-owner]')?.dataset.popoverOwner === id;
  }

  function contains(target: EventTarget | null) {
    return target instanceof Node && (root.current?.contains(target) || panelRef.current?.contains(target) || owns(target));
  }

  useLayoutEffect(() => {
    const trigger = button.current;
    const panel = panelRef.current;
    const content = contentRef.current;
    if (!open || !trigger || !panel || !content) return;
    const viewport = window.visualViewport;
    const scroller = trigger.closest('.top-bar-scroll, .sidebar-content');

    const position = () => {
      const anchor = trigger.getBoundingClientRect();
      const track = scroller?.getBoundingClientRect();
      const outsideTrack = track && (
        (track.width > 0 && (anchor.right <= track.left || anchor.left >= track.right)) ||
        (track.height > 0 && (anchor.bottom <= track.top || anchor.top >= track.bottom))
      );
      if (outsideTrack || trigger.closest('[hidden], [inert]') || trigger.checkVisibility?.() === false) {
        setOpen(false);
        return;
      }

      const width = viewport?.width ?? window.innerWidth;
      const height = viewport?.height ?? window.innerHeight;
      const originX = viewport?.offsetLeft ?? 0;
      const originY = viewport?.offsetTop ?? 0;
      const insetX = Math.min(8, width / 2);
      const insetY = Math.min(8, height / 2);
      const maxWidth = width - 2 * insetX;
      const minX = originX + insetX;
      const minY = originY + insetY;
      const maxY = originY + height - insetY;

      panel.style.setProperty('--popover-max-width', `${maxWidth}px`);
      const size = panelSize(panel);
      const panelWidth = Math.min(size.width, maxWidth);
      const panelHeight = Math.max(size.height, content.scrollHeight);
      const below = Math.max(minY, Math.min(maxY, anchor.bottom + 7));
      const above = Math.max(minY, Math.min(maxY, anchor.top - 7));
      const roomBelow = maxY - below;
      const roomAbove = above - minY;
      const placeAbove = panelHeight > roomBelow && roomAbove > roomBelow;
      const left = align === 'start' ? anchor.left : anchor.right - panelWidth;

      panel.style.left = `${Math.max(minX, Math.min(left, minX + maxWidth - panelWidth))}px`;
      panel.style.top = `${placeAbove ? above - Math.min(panelHeight, roomAbove) : below}px`;
      panel.style.maxHeight = `${placeAbove ? roomAbove : roomBelow}px`;
    };

    position();
    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(position);
    observer?.observe(trigger);
    observer?.observe(panel);
    if (scroller) observer?.observe(scroller);
    window.addEventListener('resize', position);
    viewport?.addEventListener('resize', position);
    viewport?.addEventListener('scroll', position);
    scroller?.addEventListener('scroll', position);

    const onPointer = (event: PointerEvent) => {
      if (event.target instanceof Node && !contains(event.target)) setOpen(false);
    };
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape' && !owns(event.target) && !document.querySelector('dialog[open]')) {
        event.preventDefault();
        dismiss();
      }
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey, true);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', position);
      viewport?.removeEventListener('resize', position);
      viewport?.removeEventListener('scroll', position);
      scroller?.removeEventListener('scroll', position);
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey, true);
    };
  });

  const panelClasses = className.split(/\s+/).filter(Boolean).map((name) => `${name}-panel`);
  const presence = usePresence<HTMLDivElement>(open);
  useBottomScrollShade(contentRef, presence.mounted);
  return <div className={`popover ${className}`} ref={root} onBlur={(event) => {
    if (!contains(event.relatedTarget)) setOpen(false);
  }}>
    <button className="icon-button popover-trigger" type="button" ref={button} data-tip={label}
      aria-label={label} aria-expanded={open} aria-controls={open ? id : undefined} onClick={() => setOpen(!open)}
      onKeyDown={(event) => {
        if (!open || event.key !== 'Tab' || event.shiftKey) return;
        const first = panelRef.current?.querySelector<HTMLElement>(popoverControls);
        if (first) {
          event.preventDefault();
          first.focus();
        }
      }}>
      {trigger}
    </button>
    {presence.mounted && createPortal(<PresenceFrame presence={presence}>
      <div className={['popover-panel shell-menu float-rise', ...panelClasses].join(' ')} ref={panelRef} id={id} role="group" aria-label={label} tabIndex={-1}
        onKeyDown={(event) => {
          if (event.key !== 'Tab') return;
          const controls = event.currentTarget.querySelectorAll<HTMLElement>(popoverControls);
          if (event.shiftKey && (event.target === controls[0] || event.target === event.currentTarget)) {
            event.preventDefault();
            button.current?.focus({ preventScroll: true });
          } else if (!event.shiftKey && event.target === controls[controls.length - 1]) {
            // Continue the browser's tab order from the trigger's original position.
            dismiss();
          }
        }}>
        <div className="float-scroll scroll-area" ref={contentRef}>{children(dismiss, () => button.current, { id, open })}</div>
        <span className="popover-bottom-shade" aria-hidden="true" />
      </div>
    </PresenceFrame>,
      root.current?.closest('.app-shell') ?? document.body,
    )}
  </div>;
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
  </div>;
}
