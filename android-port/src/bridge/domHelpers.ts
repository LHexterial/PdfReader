const escapeLayers = [
  '.selection-popover',
  '.annotation-popover',
  '.popover-panel',
  '.focus-search-bar',
  '.tool-mode-banner',
  '.app-shell[data-immersive="true"]',
].join(', ');

export function isVisible(element: Element): boolean {
  for (let node: Element | null = element; node; node = node.parentElement) {
    const style = getComputedStyle(node);
    if (node.hasAttribute('hidden') || style.display === 'none' || style.opacity === '0') return false;
  }
  return !['hidden', 'collapse'].includes(getComputedStyle(element).visibility);
}

export function findOpenDialog(): HTMLDialogElement | undefined {
  return Array.from(document.querySelectorAll<HTMLDialogElement>('dialog[open]')).reverse().find(isVisible);
}

export function findDialogCloseButton(dialog: HTMLDialogElement): HTMLButtonElement | undefined {
  return Array.from(dialog.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')).find((button) =>
    isVisible(button) && (
      button.matches('[data-dialog-close], .dialog-close, [formmethod="dialog"], form[method="dialog"] button:not([type="button"])')
      || /^(close\b|cancel\b|关闭|取消)/i.test((button.getAttribute('aria-label') ?? button.textContent ?? '').trim())
    )
  );
}

export function hasEscapeLayer(): boolean {
  return Array.from(document.querySelectorAll(escapeLayers)).some(isVisible);
}

export function findFocusModeExitButton(): HTMLButtonElement | undefined {
  if (!document.querySelector('.app-shell[data-focus-mode="true"]')) return undefined;
  return Array.from(document.querySelectorAll<HTMLButtonElement>(
    '.document-tabs button.focus-restore-btn:not(:disabled)',
  )).find(isVisible);
}

export function findWarmupSkipButton(): HTMLButtonElement | undefined {
  return Array.from(document.querySelectorAll<HTMLButtonElement>(
    '.viewer-warmup-overlay button:not(:disabled)',
  )).find(isVisible);
}

export function findExpandedDrawerButton(): HTMLButtonElement | undefined {
  const mobile = document.querySelector('.app-shell[data-mobile-reader="true"]')
    || window.matchMedia?.('(max-width: 760px)').matches;
  if (mobile) {
    const close = Array.from(document.querySelectorAll<HTMLButtonElement>([
      '.workspace[data-left="true"] #navigation-sidebar button.narrow-panel-close:not(:disabled)',
      '.workspace[data-right="true"] #reader-inspector button.narrow-panel-close:not(:disabled)',
    ].join(', '))).find(isVisible);
    if (close) return close;
  }

  return Array.from(document.querySelectorAll<HTMLButtonElement>(
    '.mobile-bottom-bar button[aria-expanded="true"]:not(:disabled)',
  )).find(isVisible);
}
