import { liveLayouts } from '../layouts/deskLayouts';
import { CommandError } from './types';
import type { Command } from './types';

/** `list_layouts` · the saved layouts, in the reader's order. */
export const listLayouts: Command = { run: liveLayouts };

/** `open_layout` · `LayoutsHost` opens it, because opening needs the reader store. */
export const openLayout: Command = {
  async run(id) {
    if (id === undefined) return;
    if (typeof id !== 'string' || !(await liveLayouts()).some(layout => layout.id === id)) throw new CommandError('not-found', 'layout');
    window.dispatchEvent(new CustomEvent('lexipdf:open-layout', { detail: id }));
  },
};

/** `save_layout` · shows the dialog. Nothing is written until the reader saves it, and `args.name` only fills the field. */
export const saveLayout: Command = {
  async run(args, context) {
    if (context.documentId) window.dispatchEvent(new CustomEvent('lexipdf:save-layout', { detail: { args, context } }));
  },
};
