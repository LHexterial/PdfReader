import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { WHATS_NEW_VERSION } from '../src/components/layout/WhatsNewCard';
import { translate } from '../src/i18n';

it('releases v0.18.0 with its own What’s New card', () => {
  const pkg = JSON.parse(readFileSync('package.json', 'utf8')) as { version: string };
  const lock = JSON.parse(readFileSync('package-lock.json', 'utf8')) as { version: string; packages: Record<string, { version: string }> };
  expect([pkg.version, lock.version, lock.packages[''].version]).toEqual(['0.18.0', '0.18.0', '0.18.0']);
  expect(WHATS_NEW_VERSION).toBe('0.18');
  expect(translate('en', 'whatsNew.title')).toBe('Everything in its place');
  expect(translate('zh-CN', 'whatsNew.title')).toBe('各归其位');
  expect(translate('en', 'whatsNew.body')).toBe('Pages and panels glide to their new place and keep the line you’re reading. Deleted rows close up, and Undo opens the gap again. Point at a note to light its passage, or at a passage to light its note.');
  expect(translate('zh-CN', 'whatsNew.body')).toBe('页面和面板会平滑地移到新位置，正在读的那一行保持不动；删除一行后，下方内容会补上来，撤销时再让出位置；指向笔记，对应的原文会亮起，反过来也一样');
});
