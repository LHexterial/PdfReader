import { Style } from '@capacitor/status-bar';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { startStatusBarSync } from '../src/bridge/statusBarSync';

const { setStyle, setBackgroundColor, setTheme, setImmersive, setKeepScreenOn, isPluginAvailable } = vi.hoisted(() => ({
  setStyle: vi.fn(),
  setBackgroundColor: vi.fn(),
  setTheme: vi.fn().mockResolvedValue(undefined),
  setImmersive: vi.fn().mockResolvedValue(undefined),
  setKeepScreenOn: vi.fn().mockResolvedValue(undefined),
  isPluginAvailable: vi.fn(),
}));

vi.mock('@capacitor/core', () => ({
  Capacitor: { isPluginAvailable },
  registerPlugin: () => ({ setTheme, setImmersive, setKeepScreenOn }),
}));

vi.mock('@capacitor/status-bar', () => ({
  Style: { Light: 'LIGHT', Dark: 'DARK' },
  StatusBar: { setStyle, setBackgroundColor },
}));

let disconnect: (() => void) | undefined;

beforeEach(() => {
  vi.clearAllMocks();
  isPluginAvailable.mockReturnValue(false);
});

afterEach(() => {
  disconnect?.();
  disconnect = undefined;
  document.head.replaceChildren();
  document.body.replaceChildren();
});

describe('startStatusBarSync', () => {
  it.each([
    ['light', '#f4f3ef', Style.Light],
    ['sepia', '#eae2d0', Style.Light],
    ['dark', '#141517', Style.Dark],
  ])('immediately applies the %s theme', (theme, color, style) => {
    document.body.innerHTML = `<main class="app-shell" data-theme="${theme}"></main>`;
    disconnect = startStatusBarSync();
    expect(setStyle).toHaveBeenCalledExactlyOnceWith({ style });
    expect(setBackgroundColor).toHaveBeenCalledExactlyOnceWith({ color });
  });

  it('uses the native Android plugin to update system bars, immersive mode, and screen wake lock', async () => {
    isPluginAvailable.mockReturnValue(true);
    document.head.innerHTML = '<meta name="theme-color" content="#eae2d0">';
    document.body.innerHTML = '<main class="app-shell" data-theme="sepia"><div class="workspace"></div></main>';
    disconnect = startStatusBarSync();
    expect(setTheme).toHaveBeenCalledExactlyOnceWith({ color: '#eae2d0', style: Style.Light });
    expect(setImmersive).toHaveBeenLastCalledWith({ immersive: false });
    expect(setKeepScreenOn).toHaveBeenLastCalledWith({ enabled: true });

    const shell = document.body.querySelector<HTMLElement>('.app-shell')!;
    const workspace = document.body.querySelector<HTMLElement>('.workspace')!;
    shell.dataset.immersive = 'true';
    await Promise.resolve();
    expect(setImmersive).toHaveBeenLastCalledWith({ immersive: true });

    workspace.setAttribute('hidden', '');
    await Promise.resolve();
    expect(setKeepScreenOn).toHaveBeenLastCalledWith({ enabled: false });
  });

  it('observes meta changes and shell insertion, deduplicates updates and disconnects', async () => {
    document.head.innerHTML = '<meta name="theme-color" content="#141517">';
    disconnect = startStatusBarSync();
    expect(setBackgroundColor).toHaveBeenLastCalledWith({ color: '#141517' });

    const meta = document.head.querySelector('meta')!;
    meta.content = ' #EAE2D0 ';
    await Promise.resolve();
    expect(setBackgroundColor).toHaveBeenLastCalledWith({ color: '#eae2d0' });

    document.body.innerHTML = '<main class="app-shell" data-theme="light"></main>';
    await Promise.resolve();
    expect(setBackgroundColor).toHaveBeenLastCalledWith({ color: '#f4f3ef' });

    const shell = document.body.querySelector<HTMLElement>('.app-shell')!;
    shell.dataset.theme = 'dark';
    await Promise.resolve();
    expect(setStyle).toHaveBeenLastCalledWith({ style: Style.Dark });
    expect(setBackgroundColor).toHaveBeenLastCalledWith({ color: '#141517' });

    meta.content = '#141517';
    await Promise.resolve();
    expect(setBackgroundColor).toHaveBeenCalledTimes(4);

    disconnect();
    shell.dataset.theme = 'sepia';
    await Promise.resolve();
    expect(setBackgroundColor).toHaveBeenCalledTimes(4);
  });
});
