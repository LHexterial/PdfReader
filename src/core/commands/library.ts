import { collectionsStorage } from '../storage/db';
import type { Command } from './types';

export const listCollections: Command = {
  async run() {
    return Object.values(await collectionsStorage.get()).filter(item => item.removedAt === undefined)
      .sort((a, b) => a.order - b.order);
  },
};
// WP7 connects these to the Library.
export const assignCollection: Command = { async run() {} };
export const showShelf: Command = { async run() {} };
