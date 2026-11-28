import { Capacitor, registerPlugin } from '@capacitor/core';
import { StatusBar, Style } from '@capacitor/status-bar';

const themes = {
  light: { color: '#f4f3ef', style: Style.Light },
  sepia: { color: '#eae2d0', style: Style.Light },
  dark: { color: '#141517', style: Style.Dark },
} as const;

const themeMeta = 'meta[name="theme-color"]';
const appShell = '.app-shell[data-theme]';

export type SystemBarTheme = (typeof themes)[keyof typeof themes];

export interface SystemBarsPluginLike {
  setTheme(theme: SystemBarTheme): Promise<void>;
  setImmersive(options: { immersive: boolean }): Promise<void>;
  setKeepScreenOn(options: { enabled: boolean }): Promise<void>;
  openExternalUrl(options: { url: string; toolbarColor?: string }): Promise<void>;
}

export const SystemBars = registerPlugin<SystemBarsPluginLike>('LexiPDFSystemBars');

export function readCurrentTheme(): SystemBarTheme {
  const shellTheme = document.querySelector(appShell)?.getAttribute('data-theme');
  if (shellTheme === 'light' || shellTheme === 'sepia' || shellTheme === 'dark') return themes[shellTheme];

  const metaColor = document.querySelector(themeMeta)?.getAttribute('content')?.trim().toLowerCase();
  return Object.values(themes).find(({ color }) => color === metaColor) ?? themes.light;
}

function isImmersiveActive(): boolean {
  return Boolean(document.querySelector('.app-shell[data-immersive="true"]'));
}

function isReaderActive(): boolean {
  const workspace = document.querySelector('.workspace');
  return Boolean(workspace && !workspace.hasAttribute('hidden'));
}

async function applyTheme(theme: SystemBarTheme): Promise<void> {
  if (Capacitor.isPluginAvailable('LexiPDFSystemBars')) {
    await SystemBars.setTheme(theme);
    return;
  }
  await Promise.all([
    StatusBar.setStyle({ style: theme.style }),
    StatusBar.setBackgroundColor({ color: theme.color }),
  ]);
}

export function startStatusBarSync(): () => void {
  let appliedTheme: SystemBarTheme | undefined;
  let appliedImmersive: boolean | undefined;
  let appliedKeepScreenOn: boolean | undefined;

  const sync = () => {
    const theme = readCurrentTheme();
    if (theme !== appliedTheme) {
      appliedTheme = theme;
      void applyTheme(theme).catch((error: unknown) => {
        if (appliedTheme === theme) appliedTheme = undefined;
        console.warn('LexiPDF could not sync the system bars.', error);
      });
    }

    if (!Capacitor.isPluginAvailable('LexiPDFSystemBars')) return;

    const immersive = isImmersiveActive();
    if (immersive !== appliedImmersive) {
      appliedImmersive = immersive;
      void SystemBars.setImmersive({ immersive }).catch((error: unknown) => {
        if (appliedImmersive === immersive) appliedImmersive = undefined;
        console.warn('LexiPDF could not update immersive system bars.', error);
      });
    }

    const keepScreenOn = isReaderActive();
    if (keepScreenOn !== appliedKeepScreenOn) {
      appliedKeepScreenOn = keepScreenOn;
      void SystemBars.setKeepScreenOn({ enabled: keepScreenOn }).catch((error: unknown) => {
        if (appliedKeepScreenOn === keepScreenOn) appliedKeepScreenOn = undefined;
        console.warn('LexiPDF could not update screen wake lock.', error);
      });
    }
  };

  const observer = new MutationObserver(sync);
  observer.observe(document.documentElement, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ['content', 'name', 'data-theme', 'data-immersive', 'hidden'],
  });
  sync();
  return () => observer.disconnect();
}
