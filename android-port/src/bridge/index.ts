import { Capacitor } from '@capacitor/core';
import { installBackButtonHandler } from './backButton';
import { installCorsFetchBridge } from './corsFetchBridge';
import { installExternalLinkBridge } from './externalLinkBridge';
import { installHapticsBridge } from './hapticsBridge';
import { installLaunchQueueBridge } from './launchQueueBridge';
import { installShareBridge } from './shareBridge';
import { startStatusBarSync } from './statusBarSync';
import { installServiceWorkerGuard } from './swGuard';
import { installTouchEnhancements } from './touchEnhancements';
import { installWakeLockBridge } from './wakeLockBridge';

if (Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android') {
  document.documentElement.classList.add('lexipdf-android');

  // Install synchronously so the Web app sees SW guard, launchQueue, wakeLock, haptics, share, and fetch bridges immediately.
  for (const install of [
    installServiceWorkerGuard,
    installLaunchQueueBridge,
    installWakeLockBridge,
    installHapticsBridge,
    installShareBridge,
    installCorsFetchBridge,
    installExternalLinkBridge,
    startStatusBarSync,
    installBackButtonHandler,
    installTouchEnhancements,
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
