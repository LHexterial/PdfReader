'use strict';

const { contextBridge, ipcRenderer } = require('electron');

let consumer = null;
const pendingFiles = [];
const zoomListeners = new Set();

function createLaunchHandle(entry) {
  return {
    async getFile() {
      if (entry.unavailable) throw new Error('Launch file unavailable.');
      const bytes = await ipcRenderer.invoke('lexipdf:read-launch-file', entry.token);
      if (!bytes) throw new Error('Launch file is no longer available.');
      return new File([bytes], entry.name, {
        type: 'application/pdf',
        lastModified: entry.lastModified,
      });
    },
  };
}

function flushLaunchFiles() {
  if (!consumer || pendingFiles.length === 0) return;
  const batch = pendingFiles.splice(0);
  consumer({ files: batch.map(createLaunchHandle) });
}

ipcRenderer.on('lexipdf:launch-files', (_event, entries) => {
  if (!Array.isArray(entries) || entries.length === 0) return;
  pendingFiles.push(...entries);
  flushLaunchFiles();
});

// Quiet transient pill when scaling UI via keyboard or wheel (matches LexiPDF's own CSS theme variables).
let zoomBadge = null;
let zoomBadgeTimer = null;

function showZoomBadge(factor) {
  if (!document.body) return;
  if (!zoomBadge || !zoomBadge.isConnected) {
    zoomBadge = document.createElement('div');
    zoomBadge.dataset.lexipdfZoomHud = 'true';
    zoomBadge.setAttribute('role', 'status');
    zoomBadge.setAttribute('aria-live', 'polite');
    zoomBadge.style.cssText = [
      'position:fixed',
      'left:50%',
      'bottom:20px',
      'z-index:99999',
      'pointer-events:none',
      'padding:6px 14px',
      'border-radius:var(--radius-full,999px)',
      'background:var(--modal,#fffdf9)',
      'color:var(--ink,#2e2d2a)',
      'box-shadow:var(--elev-3,0 8px 24px rgb(40 30 20/.14)),var(--edge-light,0 0 0 1px rgb(40 30 20/.08))',
      'font:560 var(--text-sm,13px)/1.2 var(--sans,system-ui,sans-serif)',
      'font-variant-numeric:tabular-nums',
      'transform:translateX(-50%)',
      'opacity:0',
    ].join(';');
    document.body.appendChild(zoomBadge);
  }
  const reduced = document.documentElement.dataset.motion === 'reduced'
    || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  zoomBadge.style.transition = reduced ? 'none' : 'opacity var(--dur-2,160ms) var(--ease-standard,ease)';
  zoomBadge.textContent = `${Math.round(factor * 100)}%`;
  zoomBadge.style.opacity = '1';
  clearTimeout(zoomBadgeTimer);
  zoomBadgeTimer = setTimeout(() => {
    if (zoomBadge) zoomBadge.style.opacity = '0';
  }, 900);
}

ipcRenderer.on('lexipdf:zoom-changed', (_event, factor, notify) => {
  if (typeof factor !== 'number') return;
  for (const listener of zoomListeners) {
    try {
      listener(factor);
    } catch {
      // Ignore listener errors.
    }
  }
  if (notify) showZoomBadge(factor);
});

contextBridge.exposeInMainWorld('lexipdfDesktop', {
  checkSubscriptionProtocols: () => ipcRenderer.invoke('lexipdf:subscription-offline-check'),
  async beginProviderRequest(url, method) {
    const id = await ipcRenderer.invoke('lexipdf:begin-provider', url, method);
    return () => ipcRenderer.send('lexipdf:end-provider', id);
  },
  setConsumer(fn) {
    if (typeof fn !== 'function') return;
    consumer = fn;
    flushLaunchFiles();
    void ipcRenderer.invoke('lexipdf:take-launch-files').then((entries) => {
      if (Array.isArray(entries) && entries.length > 0) {
        pendingFiles.push(...entries);
        flushLaunchFiles();
      }
    }).catch(() => undefined);
  },
  getZoomFactor: () => ipcRenderer.invoke('lexipdf:get-zoom-factor'),
  setZoomFactor: (factor) => ipcRenderer.invoke('lexipdf:set-zoom-factor', factor, false),
  stepZoomFactor: (direction) => ipcRenderer.invoke('lexipdf:step-zoom-factor', direction),
  onZoomChange(listener) {
    if (typeof listener !== 'function') return () => undefined;
    zoomListeners.add(listener);
    return () => { zoomListeners.delete(listener); };
  },
  zoomRange: Object.freeze({ min: 0.75, max: 1.5, step: 0.05 }),
});

// Ctrl+Alt+wheel scales UI anywhere; Ctrl+wheel outside .reader-scroll scales UI while preserving PDF zoom inside it.
let wheelDelta = 0;
let wheelResetTimer = null;
let lastWheelStepAt = -Infinity;

window.addEventListener('wheel', (event) => {
  if (!(event.ctrlKey || event.metaKey) || event.deltaY === 0) return;
  const inPdfPane = event.target instanceof Element && Boolean(event.target.closest('.reader-scroll'));
  if (inPdfPane && !event.altKey) return;
  event.preventDefault();
  event.stopPropagation();

  if (wheelDelta * event.deltaY < 0) wheelDelta = 0;
  wheelDelta += event.deltaY;
  clearTimeout(wheelResetTimer);
  wheelResetTimer = setTimeout(() => { wheelDelta = 0; }, 180);

  const now = performance.now();
  if (Math.abs(wheelDelta) < 40 || now - lastWheelStepAt < 80) return;
  const direction = wheelDelta < 0 ? 1 : -1;
  wheelDelta = 0;
  lastWheelStepAt = now;
  void ipcRenderer.invoke('lexipdf:step-zoom-factor', direction);
}, { capture: true, passive: false });

// Keep the native window background color in sync with LexiPDF's active theme so restarts never flash white.
function watchThemeColor() {
  const report = () => {
    const meta = document.querySelector('meta[name="theme-color"]');
    const content = meta?.getAttribute('content');
    if (content) ipcRenderer.send('lexipdf:theme-color', content);
  };
  report();
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    new MutationObserver(report).observe(meta, { attributes: true, attributeFilter: ['content'] });
  }
}

if (document.readyState === 'loading') {
  window.addEventListener('DOMContentLoaded', watchThemeColor, { once: true });
} else {
  watchThemeColor();
}
