import '@testing-library/jest-dom/vitest';

// jsdom has no modal dialogs; Settings and the command palette open as native dialogs (Phase 16).
if (typeof HTMLDialogElement !== 'undefined' && !HTMLDialogElement.prototype.showModal) {
  Object.defineProperties(HTMLDialogElement.prototype, {
    showModal: { configurable: true, writable: true, value(this: HTMLDialogElement) { this.open = true; } },
    close: { configurable: true, writable: true, value(this: HTMLDialogElement) {
      if (!this.open) return;
      this.open = false;
      this.dispatchEvent(new Event('close'));
    } },
  });
}
