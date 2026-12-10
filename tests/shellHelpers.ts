import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { enMessages } from '../src/i18n/en';
import { zhCNMessages } from '../src/i18n/zh-CN';
import { createSamplePdf, SAMPLE_TITLE } from './fixtures/samplePdf';

/** The desk heading greets by time of day (Phase 16), so tests match any greeting. */
export const deskHeading = /^(Good (morning|afternoon|evening)|It’s late)/;
export const deskHeadingZh = /^(早上好|下午好|晚上好|夜深了)/;

const moreLabel = /^(More|更多)$/;
const submenuLabel = /^(Reading aids|Windows|阅读辅助|分屏窗口)$/;

function findMenuAction(panel: HTMLElement, name: string | RegExp) {
  const direct = within(panel).queryByRole('button', { name });
  if (direct) return direct;
  const triggers = within(panel).queryAllByRole('button', { name: submenuLabel });
  const original = triggers.find((trigger) => trigger.getAttribute('aria-expanded') === 'true');
  for (const trigger of triggers) {
    fireEvent.click(trigger);
    const submenu = document.getElementById(trigger.getAttribute('aria-controls') ?? '');
    const found = submenu && within(submenu).queryByRole('button', { name });
    if (found) return found;
  }
  if (original) fireEvent.click(original);
  else if (triggers.length) fireEvent.pointerEnter(within(panel).getAllByRole('button')[0]);
  return null;
}

function morePanel() {
  return document.querySelector<HTMLElement>('[data-presence="open"] > .more-menu-panel');
}

/** Opens the top bar "More" menu if needed and returns the named action row inside it. */
export function menuAction(name: string | RegExp) {
  const trigger = screen.getAllByRole('button', { name: moreLabel })[0];
  if (!morePanel()) fireEvent.click(trigger);
  const panel = morePanel();
  const found = panel && findMenuAction(panel, name);
  if (!found) throw new Error(`More menu action not found: ${name}`);
  return found;
}

export function queryMenuAction(name: string | RegExp) {
  const panel = morePanel();
  if (panel) return findMenuAction(panel, name);
  const trigger = screen.queryAllByRole('button', { name: moreLabel })[0];
  if (!trigger) return null;
  fireEvent.click(trigger);
  const opened = morePanel();
  const found = opened ? findMenuAction(opened, name) : null;
  fireEvent.click(trigger);
  return found;
}

/** Runs a More menu action by its label. */
export function runMenuAction(name: string | RegExp) {
  fireEvent.click(menuAction(name));
}

export async function findPaletteAction(name: string | RegExp) {
  const paletteLabel = /^(Command palette|命令面板)$/;
  let input = screen.queryByRole('combobox', { name: paletteLabel });
  if (!input) {
    runMenuAction(paletteLabel);
    input = await screen.findByRole('combobox', { name: paletteLabel });
  }
  const palette = within(input.closest('dialog')!);
  const pattern = typeof name === 'string' ? null : new RegExp(name.source, name.flags.replace(/[gy]/g, ''));
  const messages = document.documentElement.lang === 'zh-CN' ? zhCNMessages : enMessages;
  const themes = [messages['topbar.themeLight'], messages['topbar.themeSepia'], messages['topbar.themeDark']]
    .map((theme) => messages['cmd.theme'].replace('{theme}', theme));
  const queries = typeof name === 'string' ? [name] : new Set([...Object.values(messages), ...themes].filter((label) => pattern?.test(label)));
  for (const query of queries) {
    fireEvent.change(input, { target: { value: query } });
    const option = palette.queryAllByRole('option').find((item) => {
      const label = item.querySelector('.palette-label > span')?.textContent ?? '';
      return pattern ? pattern.test(label) : label === name;
    });
    if (option) return option;
  }
  throw new Error(`Command palette action not found: ${name}`);
}

export async function runPaletteAction(name: string | RegExp) {
  fireEvent.click(await findPaletteAction(name));
  await act(async () => { await new Promise(requestAnimationFrame); });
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

/** Opens the reader-edition fixture (four pages, embedded outline) through the app's own file input, as a reader would. */
export async function openFixtureDocument(name = SAMPLE_TITLE) {
  const bytes = await createSamplePdf();
  const file = new File([bytes], name, { type: 'application/pdf' });
  Object.defineProperty(file, 'arrayBuffer', { value: async () => bytes.slice().buffer });
  const input = document.querySelector<HTMLInputElement>('input[type="file"][accept*="pdf"]');
  if (!input) throw new Error('The PDF file input is not mounted');
  fireEvent.change(input, { target: { files: [file] } });
}
