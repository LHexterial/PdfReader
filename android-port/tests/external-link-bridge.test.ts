import { afterEach, describe, expect, it, vi } from 'vitest';
import { installExternalLinkBridge } from '../src/bridge/externalLinkBridge';

let cleanup: (() => void) | undefined;

afterEach(() => {
  cleanup?.();
  cleanup = undefined;
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

describe('externalLinkBridge', () => {
  it('intercepts target=_blank external links and opens them with current theme toolbar color', () => {
    const openExternalUrl = vi.fn().mockResolvedValue(undefined);
    document.body.innerHTML = `
      <div class="app-shell" data-theme="dark">
        <a id="ext" href="https://arxiv.org/abs/2601.00001" target="_blank" rel="noopener noreferrer">Paper</a>
      </div>`;

    cleanup = installExternalLinkBridge({ plugin: { openExternalUrl }, origin: 'https://localhost' });
    const link = document.querySelector<HTMLAnchorElement>('#ext')!;
    const event = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 });
    link.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(true);
    expect(openExternalUrl).toHaveBeenCalledWith({
      url: 'https://arxiv.org/abs/2601.00001',
      toolbarColor: '#141517',
    });
  });

  it('ignores same-origin, download, and non-blank links', () => {
    const openExternalUrl = vi.fn().mockResolvedValue(undefined);
    document.body.innerHTML = `
      <a id="same" href="https://localhost/doc" target="_blank">Same</a>
      <a id="dl" href="https://example.org/file.pdf" target="_blank" download="file.pdf">Download</a>
      <a id="normal" href="https://example.org/page">Normal</a>`;

    cleanup = installExternalLinkBridge({ plugin: { openExternalUrl }, origin: 'https://localhost' });
    for (const id of ['#same', '#dl', '#normal']) {
      const link = document.querySelector<HTMLAnchorElement>(id)!;
      const event = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 });
      link.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(false);
    }
    expect(openExternalUrl).not.toHaveBeenCalled();
  });
});
