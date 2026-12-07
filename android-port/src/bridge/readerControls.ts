import { Capacitor, registerPlugin } from '@capacitor/core';

export type HapticKind = 'light' | 'selection' | 'success';

export interface ExclusionRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface ReaderControlsPluginLike {
  setKeepScreenOn(options: { enabled: boolean }): Promise<void>;
  haptic(options: { kind: HapticKind }): Promise<void>;
  setGestureExclusionRects(options: { rects: ExclusionRect[] }): Promise<void>;
}

export const ReaderControls = registerPlugin<ReaderControlsPluginLike>('LexiPDFReaderControls');

export function isReaderControlsAvailable(): boolean {
  return Capacitor.isPluginAvailable('LexiPDFReaderControls');
}
