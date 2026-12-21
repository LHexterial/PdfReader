import type { ReadTipSpec, TipPlacement, TooltipHost } from '../../core/phase28Contracts';

export const readTipSpec: ReadTipSpec = element => {
  const { tip: label, tipKeys: keys, tipDetail: detail, tipPlacement } = (element as HTMLElement).dataset;
  if (label) return { label, keys, detail, placement: tipPlacement as TipPlacement };
};

let shell: HTMLElement | undefined;
let pending: Promise<typeof import('./TooltipView') | undefined> | undefined;
const load = () => pending ??= import('./TooltipView').catch(() => {
  pending = undefined;
  return undefined;
});
let timer = 0;
let generation = 0;
let dismiss: (() => void) | undefined;
let warmUntil = 0;
let anchor: Element | DOMRect | undefined;
const coarse = () => window.matchMedia?.('(pointer: coarse)').matches;
const isDisabled = (el: Element) => el.matches(':disabled,[aria-disabled=true]');
const blocked = (el: Element) => !el.isConnected || el.matches('[aria-expanded=true]');

function hide() {
  clearTimeout(timer);
  generation++;
  anchor = undefined;
  if (dismiss) {
    dismiss();
    dismiss = undefined;
    warmUntil = performance.now() + 600;
  }
}

export const tooltipHost: TooltipHost = {
  get warm() { return !!dismiss || performance.now() < warmUntil; },
  hide,
  show(target, spec, options) {
    const warm = tooltipHost.warm;
    hide();
    if (!shell || coarse() || (target instanceof Element && blocked(target))) return;
    anchor = target;
    const ticket = generation;
    const disabled = target instanceof Element && isDisabled(target);
    // Loading starts during the delay. Leaving the anchor invalidates even a timer already awaiting the chunk.
    const view = load();
    timer = window.setTimeout(async () => {
      const module = await view;
      if (!module || !shell || ticket !== generation || coarse()
        || (target instanceof Element && (blocked(target) || disabled !== isDisabled(target)))) return;
      dismiss = module.renderTip(shell, target, spec, warm, hide);
    }, options?.immediate || warm ? 0 : target instanceof Element && target.matches(':focus-visible') ? 300 : 500);
  },
};

export function installTooltips(root: HTMLElement) {
  shell = root;
  const controller = new AbortController();
  const { signal } = controller;
  const prefetch = window.setTimeout(() => {
    const prime = () => { if (!signal.aborted && !coarse()) void load(); };
    if (window.requestIdleCallback) window.requestIdleCallback(prime);
    else prime();
  }, 2000);

  function handle(event: PointerEvent | FocusEvent) {
    const target = (event.target as Element).closest('[data-tip]');
    if (!target || (event.relatedTarget instanceof Element && event.relatedTarget.closest('[data-tip]') === target)) return;
    if (event.type.endsWith('out')) {
      if (target !== anchor) return;
      if (dismiss && event.type === 'pointerout') {
        clearTimeout(timer);
        timer = window.setTimeout(hide, 80);
      } else hide();
      return;
    }
    if (event.type === 'pointerover') {
      const pointer = event as PointerEvent;
      if (pointer.buttons || pointer.pointerType === 'touch') return;
    } else if (!target.matches(':focus-visible')) return;
    const spec = readTipSpec(target);
    if (spec) tooltipHost.show(target, spec);
  }
  for (const type of ['pointerover', 'pointerout', 'focusin', 'focusout'])
    root.addEventListener(type, handle as EventListener, { signal });
  for (const type of ['pointerdown', 'dragstart', 'wheel', 'scroll', 'resize'])
    window.addEventListener(type, hide, { capture: true, passive: true, signal });
  window.addEventListener('blur', hide, { signal });
  window.addEventListener('keydown', event => {
    if (event.key !== 'Escape') return;
    if (dismiss) {
      event.stopPropagation();
      event.preventDefault();
    }
    hide();
  }, { capture: true, signal });
  return () => {
    controller.abort();
    clearTimeout(prefetch);
    hide();
    warmUntil = 0;
    shell = undefined;
  };
}
