// @vitest-environment jsdom

import 'fake-indexeddb/auto';
import { readFileSync } from 'node:fs';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { parse } from 'postcss';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../src/App';
import { getDatabase, readerStorage } from '../src/core/storage/db';
import { enMessages } from '../src/i18n/en';
import { zhCNMessages } from '../src/i18n/zh-CN';
import { DEFAULT_AMBIENCE, DEFAULT_PREFERENCES } from '../src/store/readerState';
import { abortActiveViewTransition, runViewTransition, setMotionPreference } from '../src/utils/motion';
import { preloadReaderWorkspace, settleReaderStorage } from './readerTestIsolation';
import { deskHeading, openSettings } from './shellHelpers';

const appCss = parse(readFileSync('src/styles/app.css', 'utf8'));
const settingsCss = parse(readFileSync('src/components/layout/settings.css', 'utf8'));

function declarations(css: typeof appCss, selector: string) {
  const values: Record<string, string> = {};
  css.walkRules(selector, (rule) => {
    if (rule.parent?.type === 'atrule') return;
    rule.walkDecls(({ prop, value }) => { values[prop] = value; });
  });
  return values;
}

beforeEach(async () => {
  localStorage.clear();
  const db = await getDatabase();
  await Promise.all([db.clear('documents'), db.clear('documentBlobs'), db.clear('settings')]);
  await readerStorage.writePreferences({ ...DEFAULT_PREFERENCES, locale: 'en' });
  await preloadReaderWorkspace();
});

afterEach(async () => {
  cleanup();
  await settleReaderStorage();
  abortActiveViewTransition();
  setMotionPreference('system');
  Reflect.deleteProperty(document, 'startViewTransition');
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('Phase 19 Settings', () => {
  it('shows one PDF page appearance label in Dark and no empty group in Paper (Phase 20 · R5)', async () => {
    render(<App />);
    const dialog = within(await openSettings());
    expect(dialog.getByText('Dark adds options for how PDF pages look, under Reading')).toBeVisible();
    fireEvent.click(dialog.getByRole('tab', { name: 'Reading' }));
    expect(dialog.queryByText('PDF page appearance')).toBeNull();

    fireEvent.click(dialog.getByRole('tab', { name: 'General' }));
    fireEvent.click(dialog.getByRole('button', { name: 'Dark' }));
    fireEvent.click(dialog.getByRole('tab', { name: 'Reading' }));
    expect(dialog.getByRole('group', { name: 'PDF page appearance' })).toBeVisible();
    expect(dialog.queryByRole('heading', { level: 3, name: 'PDF page appearance' })).toBeNull();
    expect(dialog.getAllByText('PDF page appearance')).toHaveLength(1);
  });

  it('places the tabular slider values next to their labels above the full-width inputs', async () => {
    render(<App />);
    const dialog = within(await openSettings());
    fireEvent.click(dialog.getByRole('tab', { name: 'Reading' }));
    const shade = dialog.getByRole<HTMLInputElement>('slider', { name: 'Shade' });
    fireEvent.click(dialog.getByRole('tab', { name: 'Ambience' }));
    const warmth = dialog.getByRole<HTMLInputElement>('slider', { name: 'Warmth' });
    fireEvent.click(within(dialog.getByRole('group', { name: 'Daily goal' })).getByRole('button', { name: 'Minutes' }));
    const goal = dialog.getByRole<HTMLInputElement>('slider', { name: 'Minutes a day' });

    for (const [input, value] of [[shade, '45%'], [warmth, '50%'], [goal, '20']] as const) {
      const [label, output, range] = [...input.parentElement!.children];
      expect(label.tagName).toBe('LABEL');
      expect(label).toHaveAttribute('for', input.id);
      expect(output.tagName).toBe('OUTPUT');
      expect(output).toHaveAttribute('for', input.id);
      expect(output).toHaveTextContent(value);
      expect(range).toBe(input);
    }
    expect(declarations(settingsCss, '.ambience-slider')).toMatchObject({
      display: 'grid', 'grid-template-columns': 'minmax(0, 1fr) auto',
    });
    expect(declarations(settingsCss, '.ambience-slider input')).toMatchObject({
      'grid-column': '1 / -1', 'inline-size': '100%',
    });
    expect(declarations(settingsCss, '.ambience-slider output')['font-variant-numeric']).toBe('tabular-nums');
  });

  it.each([
    { locale: 'en', messages: enMessages },
    { locale: 'zh-CN', messages: zhCNMessages },
  ] as const)('keeps dependent controls mounted and describes their disabled state in $locale', async ({ locale, messages }) => {
    await readerStorage.writePreferences({
      ...DEFAULT_PREFERENCES, locale, theme: 'dark', darkPaperMode: 'dim',
      ambience: { ...DEFAULT_AMBIENCE, delights: false, peek: { enabled: false, textReferences: true } },
    });
    render(<App />);
    const dialog = within(await openSettings());
    const group = (name: string) => dialog.getByRole('group', { name });
    const button = (name: string) => dialog.getByRole('button', { name });
    const segment = (name: string, option: string) => within(group(name)).getByRole('button', { name: option });
    const slider = (name: string) => dialog.getByRole('slider', { name });
    const checkDependency = (find: () => HTMLElement[], hint: string, enable: HTMLElement, disable: HTMLElement) => {
      const controls = find();
      const nativeControls = controls.flatMap((control) => control.getAttribute('role') === 'group'
        ? within(control).getAllByRole('button') : [control]);
      const hintNode = dialog.getByText(hint);
      const expectDisabled = () => {
        expect(hintNode).toBeVisible();
        for (const control of controls) {
          expect(control).toBeVisible();
          expect(control).toHaveAttribute('aria-disabled', 'true');
          expect(control.closest('[data-disabled]')).toHaveAttribute('data-disabled', 'true');
          expect(control).toHaveAccessibleDescription(hint);
        }
        for (const native of nativeControls) {
          expect(native).toBeDisabled();
          expect(native).toHaveAttribute('aria-disabled', 'true');
        }
      };
      expectDisabled();
      fireEvent.click(enable);
      controls.forEach((control, index) => {
        expect(find()[index]).toBe(control);
        expect(control).toBeVisible();
        expect(control).not.toHaveAttribute('aria-disabled');
        expect(control.closest('[data-disabled]')).toBeNull();
        expect(control).not.toHaveAccessibleDescription(hint);
      });
      for (const native of nativeControls) expect(native).toBeEnabled();
      expect(dialog.getByText(hint)).toBe(hintNode);
      expect(hintNode).toHaveAttribute('aria-hidden', 'true');
      fireEvent.click(disable);
      expectDisabled();
    };

    const delights = await dialog.findByRole('button', { name: messages['ambience.delights'] });
    checkDependency(() => [group(messages['ambience.chapterCards'])], messages['prefs.dep.delights'], delights, delights);

    fireEvent.click(dialog.getByRole('tab', { name: messages['prefs.category.reading'] }));
    checkDependency(() => [group(messages['topbar.figureColors'])], messages['prefs.dep.nightInvert'],
      segment(messages['topbar.paperAppearance'], messages['topbar.darkPaper.invert']),
      segment(messages['topbar.paperAppearance'], messages['topbar.darkPaper.dim']));
    checkDependency(() => [slider(messages['ambience.lamp.dim'])], messages['prefs.dep.lamp'],
      segment(messages['ambience.lamp.label'], messages['ambience.lamp.followScroll']),
      segment(messages['ambience.lamp.label'], messages['ambience.lamp.off']));
    const ruler = button(messages['ambience.ruler.label']);
    checkDependency(() => [group(messages['ambience.ruler.lines']), group(messages['ambience.ruler.tint'])],
      messages['prefs.dep.ruler'], ruler, ruler);
    const peek = button(messages['ambience.peek.enabled']);
    checkDependency(() => [button(messages['ambience.peek.textReferences'])], messages['prefs.dep.peek'], peek, peek);

    fireEvent.click(dialog.getByRole('tab', { name: messages['prefs.category.ambience'] }));
    checkDependency(() => [slider(messages['ambience.warmth.strength'])], messages['prefs.dep.warmth'],
      segment(messages['ambience.warmth.label'], messages['ambience.warmth.always']),
      segment(messages['ambience.warmth.label'], messages['ambience.warmth.off']));
    checkDependency(() => [dialog.getByLabelText(messages['ambience.warmth.start']), dialog.getByLabelText(messages['ambience.warmth.end'])],
      messages['prefs.dep.warmthHours'],
      segment(messages['ambience.warmth.label'], messages['ambience.warmth.evening']),
      segment(messages['ambience.warmth.label'], messages['ambience.warmth.off']));

    expect(declarations(settingsCss, ':is(.ambience-row, .ambience-slider, .ambience-toggle, .ambience-times)[data-disabled="true"]').opacity).toBe('.4');
    expect(declarations(settingsCss, '.ambience-hint[aria-hidden="true"]').visibility).toBe('hidden');
  });
});

describe('Phase 19 theme craft', () => {
  it('draws the page rim with CSS and centers the welcome desk with the page mark inside the greeting', async () => {
    render(<App />);
    const greeting = await screen.findByRole('heading', { name: deskHeading });
    const mark = greeting.querySelector('.welcome-mark');
    expect(mark).toHaveAttribute('aria-hidden', 'true');
    await waitFor(() => expect(mark?.querySelector('[data-ornament="page-mark"] svg')).toBeInTheDocument());
    expect(declarations(appCss, '.welcome-mark').display).toBe('inline-flex');
    expect(declarations(appCss, '.welcome-scroll')).toMatchObject({
      display: 'flex', 'flex-direction': 'column', overflow: 'auto',
    });
    expect(declarations(appCss, '.welcome-shell')).toMatchObject({ flex: 'none', margin: 'auto' });
    expect(declarations(appCss, '.pdf-page')).toMatchObject({
      outline: '1px solid var(--page-rim)', 'outline-offset': '-1px',
    });
  });

  function mockThemeTransition() {
    const viewport = new EventTarget();
    vi.stubGlobal('visualViewport', viewport);
    const targets = [window, viewport];
    const listeners = targets.map((target) => ({
      add: vi.spyOn(target, 'addEventListener'), remove: vi.spyOn(target, 'removeEventListener'),
    }));
    let commit!: () => void;
    let finish!: () => void;
    const finished = new Promise<void>((resolve) => { finish = resolve; });
    const skipTransition = vi.fn();
    Object.defineProperty(document, 'startViewTransition', {
      configurable: true,
      value: (callback: () => void) => {
        commit = callback;
        return { finished, skipTransition };
      },
    });
    setMotionPreference('full');
    return {
      targets, skipTransition, finish, commit: () => commit(),
      expectResizeListenersRemoved: () => {
        for (const { add, remove } of listeners) {
          const registrations = add.mock.calls.filter(([event]) => event === 'resize');
          expect(registrations).toHaveLength(1);
          expect(remove.mock.calls.filter(([event]) => event === 'resize')).toEqual(registrations);
        }
      },
    };
  }

  it.each(['window', 'visualViewport'] as const)('skips on %s resize and commits a queued theme exactly once', async (source) => {
    const transition = mockThemeTransition();
    const shell = document.createElement('div');
    shell.dataset.theme = 'light';
    const update = vi.fn(() => { shell.dataset.theme = 'dark'; });
    const onFinished = vi.fn();
    runViewTransition(update, { onFinished });
    expect(document.documentElement).toHaveAttribute('data-view-transition', 'theme');
    expect(update).not.toHaveBeenCalled();
    expect(shell).toHaveAttribute('data-theme', 'light');

    transition.targets[source === 'window' ? 0 : 1].dispatchEvent(new Event('resize'));
    expect(transition.skipTransition).toHaveBeenCalledOnce();
    expect(document.documentElement).not.toHaveAttribute('data-view-transition');
    expect(shell).toHaveAttribute('data-theme', 'dark');
    expect(update).toHaveBeenCalledExactlyOnceWith(false);
    expect(onFinished).toHaveBeenCalledOnce();
    transition.expectResizeListenersRemoved();
    transition.commit();
    transition.finish();
    await Promise.resolve();
    expect(update).toHaveBeenCalledOnce();
    expect(onFinished).toHaveBeenCalledOnce();
  });

  it('removes both resize listeners when a theme reveal finishes normally', async () => {
    const transition = mockThemeTransition();
    const update = vi.fn();
    runViewTransition(update, { kind: 'theme' });
    transition.commit();
    transition.finish();
    await waitFor(() => expect(document.documentElement).not.toHaveAttribute('data-view-transition'));
    transition.expectResizeListenersRemoved();
    for (const target of transition.targets) target.dispatchEvent(new Event('resize'));
    expect(update).toHaveBeenCalledExactlyOnceWith(true);
    expect(transition.skipTransition).not.toHaveBeenCalled();
  });
});
