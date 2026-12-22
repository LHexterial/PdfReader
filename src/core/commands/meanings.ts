import { requestMeaningsFocus } from '../../store/meaningsView';
import type { Command } from './types';

/** `edit_meanings` · opens Settings › Papers with the first colour's field focused. */
export const editMeanings: Command = {
  async run() {
    requestMeaningsFocus();
    window.dispatchEvent(new CustomEvent('lexipdf:open-settings', { detail: 'papers' }));
  },
};
