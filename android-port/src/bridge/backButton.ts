import { App } from '@capacitor/app';
import {
  findDialogCloseButton, findExpandedDrawerButton, findFocusModeExitButton,
  findOpenDialog, findWarmupSkipButton, hasEscapeLayer,
} from './domHelpers';

const exitWindowMs = 2000;

export async function installBackButtonHandler(): Promise<() => Promise<void>> {
  let toast: HTMLDivElement | undefined;
  let timeout: ReturnType<typeof setTimeout> | undefined;
  let deadline = 0;

  function clearExitPrompt() {
    toast?.remove();
    toast = undefined;
    clearTimeout(timeout);
    timeout = undefined;
    deadline = 0;
  }

  const listener = await App.addListener('backButton', () => {
    const dialog = findOpenDialog();
    if (dialog) {
      clearExitPrompt();
      const unhandled = dialog.dispatchEvent(new Event('cancel', { cancelable: true }));
      if (unhandled && dialog.open) findDialogCloseButton(dialog)?.click();
      return;
    }

    if (hasEscapeLayer()) {
      clearExitPrompt();
      const target = document.activeElement || document.body || document;
      target.dispatchEvent(new KeyboardEvent('keydown', {
        key: 'Escape',
        bubbles: true,
        cancelable: true,
      }));
      return;
    }

    const warmupSkip = findWarmupSkipButton();
    if (warmupSkip) {
      clearExitPrompt();
      warmupSkip.click();
      return;
    }

    const focusExit = findFocusModeExitButton();
    if (focusExit) {
      clearExitPrompt();
      focusExit.click();
      return;
    }

    const drawer = findExpandedDrawerButton();
    if (drawer) {
      clearExitPrompt();
      drawer.click();
      return;
    }

    const now = performance.now();
    if (toast && now < deadline) {
      clearExitPrompt();
      void App.exitApp().catch((error: unknown) => console.warn('LexiPDF could not exit.', error));
      return;
    }

    clearExitPrompt();
    toast = document.createElement('div');
    toast.className = 'lexipdf-android-exit-toast';
    toast.setAttribute('role', 'status');
    toast.textContent = /^zh(?:-|$)/i.test(document.documentElement.lang)
      ? '再按一次返回退出 LexiPDF'
      : 'Press back again to exit LexiPDF';
    (document.body || document.documentElement).append(toast);
    deadline = now + exitWindowMs;
    timeout = setTimeout(clearExitPrompt, exitWindowMs);
  });

  return async () => {
    clearExitPrompt();
    await listener.remove();
  };
}
