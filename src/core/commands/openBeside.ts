import type { OpenBeside } from '../phase29Contracts';
import { readerStorage } from '../storage/db';
import { CommandError } from './types';
import type { Command } from './types';

let connected: OpenBeside | undefined;

/** The reader's window layout lends its action while it is on screen. */
export function connectOpenBeside(open: OpenBeside) {
  connected = open;
  return () => { if (connected === open) connected = undefined; };
}

/** `open_beside` · a paper next to the active pane, where the reader left it, or at a page, section or heading. */
export const openBeside: Command = {
  async run(args, { signal }) {
    if (args === undefined) return;
    const { documentId, location } = (args ?? {}) as { documentId?: unknown; location?: unknown };
    if (typeof documentId !== 'string') throw new CommandError('invalid', 'documentId');
    if (location !== undefined && typeof location !== 'string') throw new CommandError('invalid', 'location');
    if (!await readerStorage.getDocument(documentId)) throw new CommandError('not-found', documentId);
    if (!connected) throw new CommandError('no-document');
    if (signal?.aborted) throw new CommandError('aborted');
    return connected(documentId, { location }).catch(() => { throw new CommandError('aborted', documentId); });
  },
};
