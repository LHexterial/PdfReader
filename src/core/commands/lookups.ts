import { requestLookupsFocus } from '../../store/lookupsView';
import { lookupHistory } from '../storage/lookupHistory';
import { CommandError } from './types';
import type { Command } from './types';

const LIMIT = 50;

/** `recent_lookups` · the newest lookups, at most 50. Reads this device's history and sends nothing anywhere. */
export const recentLookups: Command = {
  async run(args) {
    const limit = (args as { limit?: unknown } | undefined)?.limit ?? LIMIT;
    if (!Number.isInteger(limit) || (limit as number) < 1) throw new CommandError('invalid', 'limit');
    return (await lookupHistory.list()).slice(0, Math.min(LIMIT, limit as number));
  },
};

/** `open_lookup_history` · shows Translate › Lookup with the history's heading focused. */
export const openLookupHistory: Command = {
  async run() {
    requestLookupsFocus();
    window.dispatchEvent(new CustomEvent('lexipdf:open-lookups'));
  },
};
