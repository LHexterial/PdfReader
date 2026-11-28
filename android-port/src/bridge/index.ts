import { Capacitor } from '@capacitor/core';
import { installBackButtonHandler } from './backButton';
import { installCorsFetchBridge } from './corsFetchBridge';
import { installExternalLinkBridge } from './externalLinkBridge';
import { installLaunchQueueBridge } from './launchQueueBridge';
import { installShareBridge } from './shareBridge';
import { startStatusBarSync } from './statusBarSync';
import { installServiceWorkerGuard } from './swGuard';

if (Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android') {
  document.documentElement.classList.add('lexipdf-android');

  // Install synchronously so the Web app sees SW guard, launchQueue, share, and fetch bridges immediately.
  for (const install of [
    installServiceWorkerGuard,
    installLaunchQueueBridge,
    installShareBridge,
    installCorsFetchBridge,
    installExternalLinkBridge,
    startStatusBarSync,
    installBackButtonHandler,
  ]) {
    try {
      void Promise.resolve(install()).catch(reportBridgeError);
    } catch (error) {
      reportBridgeError(error);
    }
  }
}

function reportBridgeError(error: unknown): void {
  console.warn('LexiPDF Android bridge could not start a feature.', error);
}
