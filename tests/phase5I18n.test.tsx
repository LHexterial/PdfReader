// @vitest-environment jsdom

import 'fake-indexeddb/auto';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../src/App';
import { getDatabase, readerStorage } from '../src/core/storage/db';
import { createTranslator, resolveLocale } from '../src/i18n';
import { enMessages } from '../src/i18n/en';
import { zhCNMessages } from '../src/i18n/zh-CN';
import { preloadReaderWorkspace, settleReaderStorage } from './readerTestIsolation';
import { deskHeading, deskHeadingZh, runPaletteAction, switchLanguage } from './shellHelpers';

beforeEach(async () => {
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: false, media: query }));
  Object.defineProperties(HTMLDialogElement.prototype, {
    showModal: { configurable: true, value(this: HTMLDialogElement) { this.open = true; } },
    close: { configurable: true, value(this: HTMLDialogElement) { this.open = false; } },
  });
  const db = await getDatabase();
  await Promise.all([db.clear('documents'), db.clear('documentBlobs'), db.clear('settings')]);
  await preloadReaderWorkspace();
});

afterEach(async () => {
  cleanup();
  await new Promise((resolve) => setTimeout(resolve, 15));
  await settleReaderStorage();
  vi.unstubAllGlobals();
});

describe('bilingual i18n catalog & resolution', () => {
  it('resolves auto locale from browser language and honors explicit overrides', () => {
    expect(resolveLocale('auto', 'zh-CN')).toBe('zh-CN');
    expect(resolveLocale('auto', 'zh-TW')).toBe('zh-CN');
    expect(resolveLocale('auto', 'zh')).toBe('zh-CN');
    expect(resolveLocale('auto', 'en-US')).toBe('en');
    expect(resolveLocale('auto', 'fr-FR')).toBe('en');
    expect(resolveLocale('zh-CN', 'en-US')).toBe('zh-CN');
    expect(resolveLocale('en', 'zh-CN')).toBe('en');
  });

  it('maintains 100% key parity between en and zh-CN catalogs and interpolates parameters', () => {
    expect(Object.keys(zhCNMessages).sort()).toEqual(Object.keys(enMessages).sort());
    const tZh = createTranslator('zh-CN');
    const tEn = createTranslator('en');
    expect(tZh('nav.pageLabel', { page: 7 })).toBe('第 7 页');
    expect(tEn('nav.pageLabel', { page: 7 })).toBe('Page 7');
  });

  it('omits sentence-final Chinese full stops throughout the Simplified Chinese catalog', () => {
    expect(Object.entries(zhCNMessages).filter(([, message]) => message.trimEnd().endsWith('。'))).toEqual([]);
  });

  it('switches the UI live to Simplified Chinese, updates html lang, and persists to IndexedDB', async () => {
    render(<App />);
    expect(screen.getByRole('heading', { name: deskHeading })).toBeVisible();

    await switchLanguage('中文');

    expect(screen.getByRole('heading', { name: deskHeadingZh })).toBeVisible();
    expect(screen.getAllByRole('button', { name: '打开本地 PDF' }).length).toBeGreaterThanOrEqual(1);
    expect(document.documentElement.lang).toBe('zh-CN');

    await runPaletteAction('快捷键');
    expect(await screen.findByRole('dialog', { name: '键盘快捷键' })).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: '关闭设置' }));

    await waitFor(async () => expect(await readerStorage.readPreferences()).toMatchObject({ locale: 'zh-CN' }));
  });

  it('reformats an existing file-drop error when the interface language changes', async () => {
    const { container } = render(<App />);
    const file = new File(['plain text'], 'notes.txt', { type: 'text/plain' });
    fireEvent.drop(container.querySelector('.app-shell')!, { dataTransfer: { types: ['Files'], files: [file] } });
    expect(await screen.findByRole('alert')).toHaveTextContent('Choose a PDF file to open it in LexiPDF.');

    await switchLanguage('中文');
    expect(screen.getByRole('alert')).toHaveTextContent('请选择一个 PDF 文件打开');
  });

  it('syncs the browser theme color with Paper, Sepia, and Dark', async () => {
    const meta = document.createElement('meta');
    meta.name = 'theme-color';
    document.head.append(meta);
    try {
      render(<App />);
      expect(meta.content).toBe('#f6f4ee');
      fireEvent.click(screen.getByRole('button', { name: 'Reading theme' }));
      for (const [theme, color] of [['Sepia', '#ece4d3'], ['Dark', '#1f1e1c'], ['Paper', '#f6f4ee']]) {
        fireEvent.click(screen.getByRole('button', { name: theme }));
        expect(meta.content).toBe(color);
      }
      await waitFor(async () => expect(await readerStorage.readPreferences()).toMatchObject({ theme: 'light' }));
    } finally {
      meta.remove();
    }
  });
});
