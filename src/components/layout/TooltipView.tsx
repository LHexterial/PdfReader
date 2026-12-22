import type { TipSpec } from '../../core/phase28Contracts';
import { isApplePlatform } from '../../utils/platformKeys';
import './tooltip.css';

function node(className: string, text?: string, tag = 'div') {
  const el = document.createElement(tag);
  el.className = className;
  if (text) el.textContent = text;
  return el;
}

function place(tip: HTMLElement, rect: DOMRect, placement: TipSpec['placement']) {
  const { width, height } = tip.getBoundingClientRect();
  const x = rect.left + rect.width / 2;
  const y = rect.top + rect.height / 2;
  const space = { top: rect.top, bottom: innerHeight - rect.bottom, left: rect.left, right: innerWidth - rect.right };
  let side = !placement || placement === 'auto' ? (y < innerHeight * .4 ? 'bottom' : 'top') : placement;
  const opposite = ({ top: 'bottom', bottom: 'top', left: 'right', right: 'left' } as const)[side];
  const vertical = side === 'top' || side === 'bottom';
  if (space[side] < (vertical ? height : width) + 16 && space[opposite] > space[side]) side = opposite;
  const clamp = (value: number, size: number) => Math.max(8, Math.min(size - 8, value));
  const left = clamp(vertical ? x - width / 2 : side === 'left' ? rect.left - width - 8 : rect.right + 8, innerWidth - width);
  const top = clamp(!vertical ? y - height / 2 : side === 'top' ? rect.top - height - 8 : rect.bottom + 8, innerHeight - height);
  tip.dataset.side = side;
  tip.style.left = left + 'px';
  tip.style.top = top + 'px';
  tip.style.setProperty('--tail-x', clamp(x - left, width) + 'px');
  tip.style.setProperty('--tail-y', clamp(y - top, height) + 'px');
}

export function renderTip(root: HTMLElement, anchor: Element | DOMRect, spec: TipSpec, warm: boolean, hide: () => void) {
  const el = anchor instanceof Element ? anchor : undefined;
  // A modal covers the shell from the top layer. Draw in the layer it keeps for toasts instead.
  const layer = el?.closest('dialog')?.querySelector('.modal-toast-layer') ?? root;
  root.querySelector('#tooltip-host')?.remove();
  const tip = node('tip');
  tip.id = 'tooltip-host';
  tip.setAttribute('role', 'tooltip');
  if (spec.title) tip.dataset.title = '';
  const row = node('tip-row');
  row.append(node('tip-label', spec.label));
  if (spec.keys) {
    const keys = node('tip-keys');
    for (const key of spec.keys.split(/\s*\+\s*(?=.)/)) {
      keys.append(node('', key === 'Shift' && isApplePlatform() ? '⇧' : key, 'kbd'));
    }
    row.append(keys);
  }
  tip.append(row);
  const note = spec.preview && tip.appendChild(node('tip-note', spec.preview));
  // Keep the accessible description separate from the visual label and keycaps.
  const described = el?.getAttribute('aria-describedby');
  if (spec.detail) {
    tip.append(node('tip-detail', spec.detail));
    if (el && !spec.title) {
      const twin = root.querySelector('#tooltip-detail') ?? root.appendChild(node('visually-hidden'));
      twin.id = 'tooltip-detail';
      twin.textContent = spec.detail;
      el.setAttribute('aria-describedby', [described, twin.id].filter(Boolean).join(' '));
    }
  }
  layer.append(tip);
  if (note && spec.previewMore) {
    const hidden = Math.round((note.scrollHeight - note.clientHeight) / parseFloat(getComputedStyle(note).lineHeight));
    if (hidden > 1) note.after(node('tip-detail', spec.previewMore(hidden)));
  }
  place(tip, anchor instanceof Element ? anchor.getBoundingClientRect() : anchor, spec.placement);
  if (warm) tip.dataset.warm = '';
  tip.dataset.state = 'entering';
  const observer = new MutationObserver(records => {
    if (!el?.isConnected || records.some(r => r.type === 'attributes')) hide();
  });
  if (el) {
    observer.observe(root, { childList: true, subtree: true });
    observer.observe(el, {
      attributes: true,
      attributeFilter: ['disabled', 'aria-disabled', 'aria-expanded', 'data-tip', 'data-tip-detail', 'data-tip-keys'],
    });
  }
  return () => {
    observer.disconnect();
    if (spec.detail && el?.getAttribute('aria-describedby')?.endsWith('tooltip-detail')) {
      if (described) el.setAttribute('aria-describedby', described);
      else el.removeAttribute('aria-describedby');
    }
    tip.setAttribute('aria-hidden', 'true');
    tip.dataset.state = 'leaving';
    tip.addEventListener('animationend', () => tip.remove(), { once: true });
    window.setTimeout(() => tip.remove(), 300);
  };
}
