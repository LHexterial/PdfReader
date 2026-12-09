/** Platform-true shortcut labels (details §3.13): ⌘ and ⌥ on Apple platforms, Ctrl and Alt elsewhere. */
export function isApplePlatform(): boolean {
  if (typeof navigator === 'undefined') return false;
  const platform = (navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData?.platform
    ?? navigator.platform ?? '';
  return /mac|iphone|ipad|ipod/i.test(platform);
}

export function modifierLabel(): string {
  return isApplePlatform() ? '⌘' : 'Ctrl';
}

export function altLabel(): string {
  return isApplePlatform() ? '⌥' : 'Alt';
}

/** Rewrites the app's "Ctrl / ⌘" and "Alt" hints for the current platform. */
export function platformShortcut(hint: string): string {
  const apple = isApplePlatform();
  return hint
    .replace(/Ctrl \/ ⌘/g, apple ? '⌘' : 'Ctrl')
    .replace(/\bAlt\b/g, apple ? '⌥' : 'Alt');
}
