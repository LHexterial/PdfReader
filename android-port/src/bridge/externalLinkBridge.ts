import { Capacitor } from '@capacitor/core';
import { readCurrentTheme, SystemBars, type SystemBarsPluginLike } from './statusBarSync';

export interface ExternalLinkBridgeOptions {
  plugin?: Pick<SystemBarsPluginLike, 'openExternalUrl'>;
  origin?: string;
}

export function installExternalLinkBridge(options: ExternalLinkBridgeOptions = {}): () => void {
  const plugin = options.plugin ?? SystemBars;
  const origin = options.origin ?? window.location.origin;

  if (!options.plugin && !Capacitor.isPluginAvailable('LexiPDFSystemBars')) {
    return () => undefined;
  }

  const onClick = (event: MouseEvent) => {
    if (event.defaultPrevented || event.button !== 0 || !(event.target instanceof Element)) return;
    const anchor = event.target.closest<HTMLAnchorElement>('a[href]');
    if (!anchor || anchor.hasAttribute('download')) return;
    const target = anchor.getAttribute('target')?.trim().toLowerCase();
    if (target !== '_blank') return;

    let parsed: URL;
    try {
      parsed = new URL(anchor.href, origin);
    } catch {
      return;
    }
    if ((parsed.protocol !== 'https:' && parsed.protocol !== 'http:') || parsed.origin === origin) {
      return;
    }

    event.preventDefault();
    const toolbarColor = readCurrentTheme().color;
    void plugin.openExternalUrl({ url: parsed.href, toolbarColor }).catch((error: unknown) => {
      console.warn('LexiPDF could not open external URL via Custom Tabs.', error);
    });
  };

  document.addEventListener('click', onClick);
  return () => document.removeEventListener('click', onClick);
}
