import type { DarkPaperMode, ReaderPreferences } from '../types';

export function isDarkPaperMode(value: unknown): value is DarkPaperMode {
  return value === 'invert' || value === 'dim' || value === 'white';
}

export function resolveDarkPaperMode(
  { darkPaperMode, darkPdfInvert }: Pick<ReaderPreferences, 'darkPaperMode' | 'darkPdfInvert'>,
): DarkPaperMode {
  return isDarkPaperMode(darkPaperMode) ? darkPaperMode : darkPdfInvert ? 'invert' : 'white';
}

export function synchronizeDarkPaperPreferences(patch: Partial<ReaderPreferences>): Partial<ReaderPreferences> {
  const { darkPaperMode, ...rest } = patch;
  if (isDarkPaperMode(darkPaperMode)) return { ...rest, darkPaperMode, darkPdfInvert: darkPaperMode === 'invert' };
  const { darkPdfInvert } = rest;
  if (typeof darkPdfInvert === 'boolean') return { ...rest, darkPaperMode: resolveDarkPaperMode({ darkPdfInvert }) };
  return rest;
}
