import { deskLayoutsStorage } from '../storage/deskLayoutsStorage';
import type { Command } from './types';

export async function liveLayouts() {
  const { layouts } = await deskLayoutsStorage.read();
  return layouts.filter(layout => layout.removedAt === undefined).sort((a, b) => a.order - b.order);
}

export const listLayouts: Command = { run: liveLayouts };
export const openLayout: Command = {
  async run(id) {
    if (typeof id === 'string') window.dispatchEvent(new CustomEvent('lexipdf:open-layout', { detail: id }));
  },
};
export const saveLayout: Command = {
  async run(args, context) {
    if (context.documentId) window.dispatchEvent(new CustomEvent('lexipdf:save-layout', { detail: { args, context } }));
  },
};
