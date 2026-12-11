// @vitest-environment jsdom

import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { act, cleanup, render, screen } from '@testing-library/react';
import { createRef } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { Ornament, scopeSvgIds } from '../src/components/ornaments/Ornament';
import { chapterNumber } from '../src/components/viewer/ChapterCard';
import { EndColophon } from '../src/components/viewer/EndColophon';
import { enMessages as en } from '../src/i18n/en';
import { zhCNMessages as zhCN } from '../src/i18n/zh-CN';

const src = resolve(__dirname, '../src');
const withoutComments = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, '');
const read = (path: string) => withoutComments(readFileSync(join(src, path), 'utf8'));
const tokens = read('styles/tokens.css');
const app = read('styles/app.css');
const annotations = read('styles/annotations.css');
const sidebar = read('components/layout/LeftSidebar.css');
const settings = read('components/layout/settings.css');
const inspector = read('components/layout/RightInspector.css');
const ornaments = read('components/ornaments/ornaments.css');
const motifs = read('components/ornaments/motifs.css');
const artDir = join(src, 'components/ornaments/art');
const art = readdirSync(artDir).filter((name) => name.endsWith('.svg'))
  .map((name) => ({ name, svg: readFileSync(join(artDir, name), 'utf8') }));

afterEach(cleanup);

describe('Phase 18 hit targets (style guide §4.4)', () => {
  it('defines the sizing tokens, 44 on touch', () => {
    expect(tokens).toMatch(/--hit-min:\s*32px;/);
    expect(tokens).toMatch(/--hit-min-coarse:\s*44px;/);
    expect(tokens).toMatch(/--control-min:\s*32px;/);
    expect(tokens).toMatch(/--close-min:\s*24px;/);
    expect(tokens).toMatch(/@media \(pointer: coarse\)\s*\{\s*:root\s*\{\s*--hit-min:\s*var\(--hit-min-coarse\);/);
  });

  it('extends small controls invisibly with ::before, leaving ::after to the clay "on" bar', () => {
    const rule = app.match(/\.hit::before,([^{]+)\{([^}]+)\}/);
    expect(rule).not.toBeNull();
    for (const group of ['.page-pill', '.document-tabs-actions', '.document-tab', '.selection-note-tools',
      '.translation-action-group', '.outline-row', '.note-colors', '.study-card-head', '.search-field']) {
      expect(rule![1]).toContain(group);
    }
    expect(rule![2]).toMatch(/inset:\s*min\(0px, calc\(50% - var\(--hit-min\) \/ 2\)\)/);
    expect(rule![2]).not.toMatch(/background|box-shadow|border/);
  });

  it('applies the P1 fixes from the audit', () => {
    // 1 · tab close: 24 visual, never clickable while invisible.
    expect(annotations).toMatch(/\.document-tab-close\s*\{\s*width:\s*var\(--control-xs\);\s*height:\s*var\(--control-xs\)/);
    expect(annotations).toMatch(/\.document-tab\[data-active="false"\]:not\(:hover, :focus-within\) \.document-tab-close\s*\{[^}]*opacity:\s*0;[^}]*pointer-events:\s*none/);
    // 2 · tab-bar actions, 3 · selection popover tools.
    expect(annotations).toMatch(/\.document-tabs-actions \.icon-button\s*\{\s*width:\s*var\(--control-sm\);\s*height:\s*var\(--control-sm\)/);
    expect(annotations).toMatch(/\.selection-note-tools \.icon-button\s*\{\s*width:\s*var\(--control-sm\);\s*height:\s*var\(--control-sm\)/);
    expect(annotations).toMatch(/\.translation-action-group \.icon-button\s*\{\s*width:\s*var\(--control-sm\);\s*height:\s*var\(--control-sm\)/);
    // 4 · settings segments, 5 · checkboxes with the whole label as the target.
    expect(settings).toMatch(/\.settings-dialog :is\(\.locale-segments, \.paper-segments, \.zoom-step-presets\) button\s*\{\s*min-height:\s*var\(--control-md\)/);
    expect(settings).toMatch(/\.settings-dialog input:is\(\[type="checkbox"\], \[type="radio"\]\)\s*\{\s*width:\s*var\(--icon-md\);\s*height:\s*var\(--icon-md\)/);
    expect(settings).toMatch(/label:has\(> input:is\(\[type="checkbox"\], \[type="radio"\]\)\)\s*\{\s*min-height:\s*var\(--control-md\)/);
  });

  it('brings the P2 and P3 controls to 32 tall', () => {
    expect(sidebar).toMatch(/\.outline-row \.icon-button\s*\{\s*width:\s*var\(--control-sm\);\s*height:\s*var\(--control-sm\)/);
    expect(sidebar).toMatch(/\.outline-toolbar \.search-field\s*\{\s*min-height:\s*var\(--control-md\)/);
    expect(settings).toMatch(/\.settings-close\s*\{\s*width:\s*var\(--hit-min\);\s*height:\s*var\(--hit-min\)/);
    for (const [stylesheet, selector] of [
      [settings, '.translation-setting-actions .button'],
      [app, '.tool-mode-chip .button'],
      [inspector, '.translation-history-head .button'],
    ]) {
      expect(stylesheet, selector).toMatch(new RegExp(`${selector.replace(/[.[\]]/g, '\\$&')}\\s*\\{\\s*min-height:\\s*var\\(--control-md\\)`));
    }
    for (const selector of ['.native-import-banner .button', '.pwa-update-toast .button', '.toast-undo']) {
      expect(annotations, selector).toMatch(new RegExp(`${selector.replace(/[.[\]]/g, '\\$&')}\\s*\\{\\s*min-height:\\s*var\\(--control-md\\)`));
    }
    expect(annotations).toMatch(/\.toolbar-colors \.annotation-color-button\s*\{[^}]*width:\s*var\(--hit-min\);\s*min-height:\s*var\(--hit-min\)/);
    expect(app).toMatch(/\.paper-segments button,[^{]*\{[^}]*min-height:\s*var\(--control-md\)/);
    expect(app).toMatch(/\.index-tab\s*\{[^}]*min-height:\s*var\(--control-md\)/);
    expect(inspector).toMatch(/\.text-switcher button\s*\{[^}]*min-height:\s*var\(--control-md\)/);
    expect(app).toMatch(/\.popover-panel button\s*\{[^}]*min-height:\s*var\(--control-md\)/);
    expect(app).toMatch(/\.wordmark\s*\{[^}]*min-height:\s*var\(--control-md\)/);
  });
});

describe('Phase 18 motifs and ornaments (style guide §9.7)', () => {
  it('gives every theme its motif inks and removes motifs in high contrast and forced colours', () => {
    expect(tokens.match(/^\s*--motif-ink:/gm)).toHaveLength(3);
    expect(tokens.match(/^\s*--motif-ink-strong:/gm)).toHaveLength(3);
    expect(tokens).toMatch(/--ornament-ink:\s*var\(--quiet\)/);
    expect(tokens).toMatch(/--ornament-accent:\s*var\(--accent\)/);
    expect(tokens).toMatch(/@media \(prefers-contrast: more\), \(forced-colors: active\)\s*\{\s*\.app-shell, \.app-shell\[data-theme\]\s*\{\s*--motif-ink:\s*transparent;\s*--motif-ink-strong:\s*var\(--line\)/);
  });

  it('keeps the motif tiles out of the entry stylesheets and paints only tiles that exist', () => {
    for (const css of [tokens, app, annotations, read('styles/motion.css')]) {
      expect(css).not.toMatch(/--motif-(?!ink)[\w-]+:/);
      expect(css).not.toMatch(/@keyframes m-/);
    }
    const lazyDir = 'components/ornaments/motifs';
    const motifDefinitions = [motifs, ...readdirSync(join(src, lazyDir))
      .filter((name) => name.endsWith('.css'))
      .map((name) => read(join(lazyDir, name)))].join('\n');
    const defined = new Set([...motifDefinitions.matchAll(/(--motif-[\w-]+):/g)].map(([, name]) => name));
    const sourceCss = readdirSync(src, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile() && entry.name.endsWith('.css'))
      .map((entry) => withoutComments(readFileSync(join(entry.parentPath, entry.name), 'utf8'))).join('\n');
    const used = new Set([...sourceCss.matchAll(/var\(\s*(--motif-[\w-]+)\s*[,)]/g)]
      .map(([, name]) => name).filter((name) => name !== '--motif-ink' && name !== '--motif-ink-strong'));
    // WP0 stages these definitions before their consumers land in WP6 and WP9. Remove this allowance in WP11.
    const awaitingConsumers = new Set(['--motif-type-lines', '--motif-dot-grid', '--motif-halftone-fade', '--motif-ruled-lines']);
    for (const name of awaitingConsumers) expect(defined.has(name), name).toBe(true);
    expect([...used].sort()).toEqual([...defined].filter((name) => used.has(name) || !awaitingConsumers.has(name)).sort());
    // A mask only: a tile never carries colour of its own beyond black.
    for (const [, tile] of motifDefinitions.matchAll(/url\("([^"]+)"\)/g)) expect(decodeURIComponent(tile)).not.toMatch(/#(?!000\b)[0-9a-f]{3,8}/i);
  });

  it('exports inline art that takes every colour from the container', () => {
    expect(art.length).toBeGreaterThanOrEqual(10);
    for (const { name, svg } of art) {
      expect(svg, name).toMatch(/^<svg viewBox="[\d .]+"/);
      expect(svg, name).not.toMatch(/<style|<title|<!--|xmlns=/);
      expect(svg.match(/^<svg[^>]*>/)![0], name).not.toMatch(/\s(width|height)="/);
      expect(svg, name).not.toMatch(/#[0-9a-f]{3,8}\b(?!\))/i);
      expect(svg, name).not.toMatch(/--illus-|var\(--[\w-]+\s*,/);
      expect(svg, name).not.toMatch(/sparkle|star/i);
      if (name === 'margin-bracket.svg') expect(svg, name).toContain('preserveAspectRatio="none"');
      if (name.startsWith('tile-')) expect(svg, name).toMatch(/(?:fill|stroke)="currentColor"/);
    }
  });

  it('animates only from hidden states with tokens, and stops for both reduced-motion paths', () => {
    const used = new Set(art.flatMap(({ svg }) => [...svg.matchAll(/class="(m-[\w-]+)/g)].map(([, name]) => name)));
    for (const name of used) expect(ornaments, name).toMatch(new RegExp(`\\.${name}\\b`));
    const keyframes = [...ornaments.matchAll(/@keyframes (m-[\w-]+)\s*\{\s*(from|0%)\s*\{([^}]*)\}/g)];
    expect(keyframes.length).toBeGreaterThanOrEqual(13);
    for (const [, name, , from] of keyframes) {
      expect(from, name).toMatch(/opacity:\s*0|scaleX\(0\)|scaleY\(0\)|stroke-dashoffset:\s*1/);
    }
    expect(ornaments).not.toMatch(/\d(ms|s)\b(?![\w-])/);
    expect(ornaments).toMatch(/@media \(prefers-reduced-motion: reduce\)\s*\{\s*html:not\(\[data-motion="full"\]\) :is\([^)]*\.m-draw[^)]*\.m-loop-travel\) \{ animation: none; \}/);
    expect(ornaments).toMatch(/html\[data-motion="reduced"\] :is\([^)]*\.m-draw[^)]*\.m-loop-travel\) \{ animation: none; \}/);
    expect(ornaments).toMatch(/\.ornament\[data-still\] :is\([^)]*\.m-draw/);
    // Only the two loops repeat.
    expect([...ornaments.matchAll(/infinite/g)]).toHaveLength(2);
  });

  it('scopes gradient ids per instance so copies never share them', () => {
    const svg = '<svg viewBox="0 0 10 10"><linearGradient id="g"/><path stroke="url(#g)"/><use href="#g"/></svg>';
    expect(scopeSvgIds(svg, 'a')).toBe('<svg viewBox="0 0 10 10"><linearGradient id="g-a"/><path stroke="url(#g-a)"/><use href="#g-a"/></svg>');
    const leaves = art.find(({ name }) => name === 'leaves-unfurl.svg')!.svg;
    const { container } = render(<><Ornament svg={leaves} name="leaves" /><Ornament svg={leaves} name="leaves" /></>);
    const ids = [...container.querySelectorAll('[id]')].map(({ id }) => id);
    expect(ids).toHaveLength(4);
    expect(new Set(ids).size).toBe(4);
    for (const path of container.querySelectorAll('[stroke^="url(#"]')) {
      expect(ids).toContain(path.getAttribute('stroke')!.slice(5, -1));
    }
  });

  it('renders ornaments hidden from assistive technology, with a still mode', () => {
    const { container } = render(<Ornament svg={art[0].svg} name="first" still data-c="tl" className="corner" />);
    const ornament = container.querySelector('.ornament')!;
    expect(ornament).toHaveAttribute('aria-hidden', 'true');
    expect(ornament).toHaveAttribute('data-still', 'true');
    expect(ornament).toHaveAttribute('data-ornament', 'first');
    expect(ornament).toHaveAttribute('data-c', 'tl');
    expect(ornament).toHaveClass('corner');
  });
});

describe('Phase 18 applied ornaments', () => {
  it('reads a chapter number for the medallion without guessing one', () => {
    expect(chapterNumber('2 From pixels to structure')).toEqual({ number: '2', rest: 'From pixels to structure' });
    expect(chapterNumber('3. Methods')).toEqual({ number: '3', rest: 'Methods' });
    expect(chapterNumber('Chapter 4: Results')).toEqual({ number: '4', rest: 'Chapter 4: Results' });
    expect(chapterNumber('第 5 章 讨论')).toEqual({ number: '5', rest: '第 5 章 讨论' });
    expect(chapterNumber('Preface')).toEqual({ number: undefined, rest: 'Preface' });
    expect(chapterNumber('2024 in review')).toEqual({ number: undefined, rest: '2024 in review' });
    expect(chapterNumber('3D printing')).toEqual({ number: undefined, rest: '3D printing' });
  });

  it('ends the document with a colophon that unfurls once the end is in view', () => {
    const root = createRef<HTMLElement>();
    const scroller = document.createElement('main');
    Object.assign(root, { current: scroller });
    scroller.getBoundingClientRect = () => ({ top: 0, bottom: 600, height: 600 }) as DOMRect;
    const view = render(<EndColophon pages={12} near={false} root={root} />);
    expect(screen.getByText('End of document · 12 pages')).toBeInTheDocument();
    expect(view.container.querySelector('[data-ornament="leaves-unfurl"]')).toBeNull();
    const colophon = view.container.querySelector<HTMLElement>('.end-colophon')!;
    colophon.getBoundingClientRect = () => ({ top: 700, height: 60 }) as DOMRect;
    view.rerender(<EndColophon pages={12} near root={root} />);
    expect(view.container.querySelector('[data-ornament="leaves-unfurl"]')).toBeNull();
    colophon.getBoundingClientRect = () => ({ top: 540, height: 60 }) as DOMRect;
    act(() => { scroller.dispatchEvent(new Event('scroll')); });
    expect(view.container.querySelector('[data-ornament="leaves-unfurl"]')).not.toBeNull();
    view.rerender(<EndColophon pages={1} near root={root} />);
    expect(screen.getByText('End of document · 1 page')).toBeInTheDocument();
  });

  it('keeps the new copy bilingual, with no full stop in Chinese', () => {
    for (const key of ['viewer.endOfDocument', 'viewer.endOfDocumentOne', 'whatsNew.title', 'whatsNew.body'] as const) {
      expect(en[key], key).toBeTruthy();
      expect(zhCN[key], key).toBeTruthy();
      expect(zhCN[key]).not.toContain('。');
    }
    expect(zhCN['viewer.endOfDocument']).toContain('{count}');
  });
});
