import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// Geometry contracts that keep document switches free of layout shift (measured in Chromium; jsdom has no layout).
const src = resolve(__dirname, '../src');
const withoutComments = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, '');
const read = (path: string) => withoutComments(readFileSync(join(src, path), 'utf8'));
const annotations = read('styles/annotations.css');
const app = read('styles/app.css');
const rule = (css: string, selector: string) => {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // A whole rule: the selector starts the stylesheet or follows a block boundary, so list members don't match.
  return css.match(new RegExp(`(?:^|[{}])\\s*${escaped}\\s*\\{([^}]*)\\}`))?.[1] ?? '';
};

describe('tab strip stability', () => {
  it('grows the connected tab down into the desk without moving its top or label line', () => {
    const list = rule(annotations, '.document-tabs[data-connected] .document-tabs-list');
    // The list is the bar plus the 1px overlap into the desk, with no bottom padding.
    expect(list).toMatch(/height:\s*calc\(100% \+ 1px\)/);
    expect(list).toMatch(/padding:\s*0 var\(--tab-foot-size\);/);
    // Other tabs stand off the list's bottom by the bar's margin plus that 1px, so every tab top is the list top.
    expect(rule(annotations, '.document-tabs[data-connected] .document-tab'))
      .toMatch(/margin-bottom:\s*calc\(var\(--space-1\) \+ 1px\)/);
    const connected = rule(annotations, '.document-tabs[data-connected] .document-tab[data-connected]');
    expect(connected).toMatch(/height:\s*100%/);
    expect(connected).toMatch(/margin-bottom:\s*0/);
    // The growth is all padding, so the content box (and the label) stays where an inactive tab's is.
    expect(connected).toMatch(/padding-bottom:\s*calc\(var\(--space-1\) \+ 1px\)/);
    expect(rule(annotations, '[data-connected] > .document-tab-progress')).toMatch(/bottom:\s*calc\(var\(--space-1\) \+ 3px\)/);
  });

  it('reserves the active label weight so activation never widens a tab', () => {
    expect(annotations).toMatch(/\.document-tab\[data-active="true"\]\s*\{\s*font-weight:\s*560;/);
    const sizer = rule(annotations, '.document-tab-label::after');
    expect(sizer).toMatch(/content:\s*attr\(data-text\)/);
    expect(sizer).toMatch(/font-weight:\s*560/);
    expect(sizer).toMatch(/visibility:\s*hidden/);
    expect(sizer).toMatch(/height:\s*0/);
    expect(rule(annotations, '.document-tab-label')).toMatch(/grid-template-columns:\s*minmax\(0, auto\)/);
  });

  it('gives the waiting desk the reader gutter, so the page pill centre is right before the viewer mounts', () => {
    expect(rule(app, '.viewer-wait')).toMatch(/scrollbar-gutter:\s*stable/);
    expect(rule(app, '.reader-scroll')).toMatch(/scrollbar-gutter:\s*stable/);
    const appTsx = readFileSync(join(src, 'App.tsx'), 'utf8');
    expect(appTsx.match(/querySelector(?:<HTMLElement>)?\('\.reader-scroll, \.viewer-wait'\)/g)).toHaveLength(2);
    const split = readFileSync(join(src, 'components/viewer/SplitWorkspace.tsx'), 'utf8');
    expect(split).toContain('className="viewer-wait scroll-area"');
  });
});
