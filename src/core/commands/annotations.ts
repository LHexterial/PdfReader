import { colorMeaningsStorage } from '../storage/colorMeanings';
import { notImplemented } from './registry';
import type { Command } from './types';

/** `get_color_meanings` · the reader's names by colour; an empty record when there are none. */
export const getColorMeanings: Command = {
  run: async () => (await colorMeaningsStorage.read())?.meanings ?? {},
};
/* Stubs from WP1: WP9 · second pass (W4) replaces these bodies. */
export const planAnnotationPass: Command = { run: notImplemented };
export const startSecondPass: Command = { run: notImplemented };
