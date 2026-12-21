// @vitest-environment jsdom

import 'fake-indexeddb/auto';
import { readFileSync } from 'node:fs';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { dependencies, version } from '../package.json';
import App from '../src/App';
import { readerStorage } from '../src/core/storage/db';
import { DEFAULT_PREFERENCES } from '../src/store/readerState';
import { preloadReaderWorkspace, settleReaderStorage } from './readerTestIsolation';
import { openSettings } from './shellHelpers';

let phone = false;

beforeEach(async () => {
  phone = false;
  vi.stubGlobal('matchMedia', (media: string) => ({
    matches: phone && media.includes('max-width: 760px'), media, addEventListener() {}, removeEventListener() {},
  }));
  localStorage.clear();
  await readerStorage.writePreferences({ ...DEFAULT_PREFERENCES, locale: 'en' });
  await preloadReaderWorkspace();
});

afterEach(async () => {
  cleanup();
  await settleReaderStorage();
  vi.unstubAllGlobals();
});

describe('Phase 21 About', () => {
  it.each(['desktop', 'phone'])('opens the eighth tab from the %s list and labels the pane and dialog', async (device) => {
    phone = device === 'phone';
    render(<App />);
    const dialog = await openSettings();
    const settings = within(dialog);
    if (phone) {
      fireEvent.click(settings.getByRole('button', { name: 'All settings' }));
      expect(dialog).toHaveAttribute('data-view', 'list');
    }
    const tabs = settings.getAllByRole('tab');
    expect(tabs).toHaveLength(9);
    expect(tabs[8]).toHaveAccessibleName('About');
    fireEvent.click(tabs[8]);
    const heading = await settings.findByRole('heading', { name: 'About LexiPDF' });
    expect(dialog).toHaveAttribute('data-view', 'detail');
    expect(dialog).toHaveAttribute('aria-labelledby', heading.id);
    expect(settings.getByRole('tabpanel')).toHaveAttribute('aria-labelledby', heading.id);
    expect(settings.getByText(`Version ${version}`)).toBeVisible();
    expect(dialog.querySelectorAll('[data-ornament="corner-flourish"][aria-hidden="true"]')).toHaveLength(4);
  });

  it('opens About from the Settings group in the command palette', async () => {
    render(<App />);
    await screen.findByRole('searchbox', { name: 'Search recent documents' });
    fireEvent.keyDown(document, { key: 'k', ctrlKey: true });
    const palette = within(await screen.findByRole('dialog', { name: 'Command palette' }));
    fireEvent.change(palette.getByRole('combobox'), { target: { value: 'About' } });
    const group = palette.getByRole('group', { name: 'Settings' });
    const option = within(group).getByRole('option');
    expect(option).toHaveTextContent('About');
    fireEvent.click(option);
    expect(await screen.findByRole('dialog', { name: 'About LexiPDF' })).toBeVisible();
  });

  it('credits every runtime package with its installed license and separates KaTeX fonts', async () => {
    render(<App />);
    const settings = within(await openSettings());
    fireEvent.click(settings.getByRole('tab', { name: 'About' }));
    await settings.findByRole('heading', { name: 'Made with' });
    const packages: string[] = [];
    for (const term of settings.getAllByRole('term')) {
      const name = (term.querySelector('span') ?? term).textContent!;
      const license = term.nextElementSibling?.textContent;
      if (name === 'KaTeX') {
        expect(license).toBe('OFL-1.1');
        continue;
      }
      packages.push(name);
      const manifest = JSON.parse(readFileSync(`node_modules/${name}/package.json`, 'utf8'));
      expect(license, name).toBe(manifest.license);
    }
    expect(settings.getByText('KaTeX')).toBeVisible();
    expect(packages.sort()).toEqual(Object.keys(dependencies).sort());
  });
});
