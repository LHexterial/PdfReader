import { fireEvent, screen, waitFor, within } from '@testing-library/react';

/** The desk heading greets by time of day (Phase 16), so tests match any greeting. */
export const deskHeading = /^(Good (morning|afternoon|evening)|It’s late)/;
export const deskHeadingZh = /^(早上好|下午好|晚上好|夜深了)/;

const moreLabel = /^(More|更多)$/;

/** Opens the top bar "More" menu if needed and returns the named action row inside it. */
export function menuAction(name: string | RegExp) {
  let panel = document.querySelector<HTMLElement>('.more-menu-panel');
  if (!panel) {
    fireEvent.click(screen.getAllByRole('button', { name: moreLabel })[0]);
    panel = document.querySelector<HTMLElement>('.more-menu-panel');
  }
  if (!panel) throw new Error('More menu did not open');
  return within(panel).getByRole('button', { name });
}

export function queryMenuAction(name: string | RegExp) {
  const panel = document.querySelector<HTMLElement>('.more-menu-panel');
  if (panel) return within(panel).queryByRole('button', { name });
  const trigger = screen.queryAllByRole('button', { name: moreLabel })[0];
  if (!trigger) return null;
  fireEvent.click(trigger);
  const opened = document.querySelector<HTMLElement>('.more-menu-panel');
  const found = opened ? within(opened).queryByRole('button', { name }) : null;
  fireEvent.click(trigger);
  return found;
}

/** Runs a More menu action by its label. */
export function runMenuAction(name: string | RegExp) {
  fireEvent.click(menuAction(name));
}

/** Opens Settings at its first pane and resolves once the lazy dialog has rendered. */
export async function openSettings() {
  runMenuAction(/^(Settings|设置)$/);
  // Named by the General pane's heading, so this also waits for the lazily loaded pane.
  return screen.findByRole<HTMLDialogElement>('dialog', { name: /^(General|通用)$/ });
}

export function closeSettings() {
  fireEvent.click(screen.getByRole('button', { name: /^(Close settings|关闭设置)$/ }));
}

/** Switches the interface language from Settings › General, then closes Settings. */
export async function switchLanguage(label: string) {
  await openSettings();
  fireEvent.click(await screen.findByRole('button', { name: label }));
  closeSettings();
  await waitFor(() => { if (document.querySelector('.settings-dialog')) throw new Error('Settings still closing'); });
  // jsdom's addRange() is a no-op while any range is kept, and focus returning from the dialog can leave one.
  window.getSelection()?.removeAllRanges();
}
