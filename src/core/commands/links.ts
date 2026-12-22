import { paperLinksStorage } from '../storage/paperLinksStorage';
import type { Command } from './types';

export const identifyPaper: Command = {
  async run(id) {
    if (typeof id === 'string') return (await paperLinksStorage.get(id))?.identity;
  },
};
// WP3 and WP5 attach the graph and the float.
export const relatedOnDesk: Command = { async run() {} };
export const showConnections: Command = { async run() {} };
