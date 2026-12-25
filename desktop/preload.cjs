'use strict';

const { contextBridge, ipcRenderer } = require('electron');

let consumer = null;
const pendingFiles = [];

function createLaunchHandle(entry) {
  return {
    async getFile() {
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

contextBridge.exposeInMainWorld('lexipdfDesktop', {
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
});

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
