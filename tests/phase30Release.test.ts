import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { WHATS_NEW_VERSION } from '../src/components/layout/WhatsNewCard';
import { translate } from '../src/i18n';

it('releases v0.19.0 with its own What’s New card', () => {
  const pkg = JSON.parse(readFileSync('package.json', 'utf8')) as { version: string };
  const lock = JSON.parse(readFileSync('package-lock.json', 'utf8')) as { version: string; packages: Record<string, { version: string }> };
  expect([pkg.version, lock.version, lock.packages[''].version]).toEqual(['0.19.0', '0.19.0', '0.19.0']);
  for (const file of ['desktop/package.json', 'desktop/package-lock.json']) {
    expect(JSON.parse(readFileSync(file, 'utf8')).version).toBe(pkg.version);
  }
  expect(WHATS_NEW_VERSION).toBe('0.19');
  expect(translate('en', 'whatsNew.title')).toBe('LexiPDF on your desktop');
  expect(translate('zh-CN', 'whatsNew.title')).toBe('在桌面上阅读');
  expect(translate('en', 'whatsNew.body')).toBe('Open PDFs from your file manager on Windows or Linux. In the desktop app, adjust interface size independently of page zoom in Settings → General.');
  expect(translate('zh-CN', 'whatsNew.body')).toBe('Windows 和 Linux 桌面版支持从文件管理器打开 PDF，在「设置 → 通用」中可单独调整界面缩放，不影响文档缩放');
});
