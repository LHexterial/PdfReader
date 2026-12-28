import { createExternalState } from '../../store/externalState';
import type { SplitDirection } from '../../store/windowTree';

export interface Dock {
  host?: string;
  direction: SplitDirection;
  ratio: number;
}
interface SavedDock extends Omit<Dock, 'host'> {
  pageId: string;
  documentId: string;
  ordinal: number;
}
export const layoutKey = 'lexipdf:notebook-layout';
export const dock = createExternalState<Dock>({ direction: 'vertical', ratio: .42 });
export const clampRatio = (value: number) => Math.max(.25, Math.min(.7, value));

export function readDock(): SavedDock | undefined {
  try {
    const value = JSON.parse(localStorage.getItem(layoutKey) ?? 'null');
    if (!value || typeof value.pageId !== 'string' || typeof value.documentId !== 'string'
      || !Number.isInteger(value.ordinal) || value.ordinal < 0 || !Number.isFinite(value.ratio)
      || !['horizontal', 'vertical'].includes(value.direction)) return;
    return { ...value, ratio: clampRatio(value.ratio) };
  } catch { return; }
}

export function saveDock(value?: SavedDock) {
  try {
    if (value) localStorage.setItem(layoutKey, JSON.stringify(value));
    else localStorage.removeItem(layoutKey);
  } catch { /* Reading and editing still work without session storage. */ }
}
