import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import postcss, { parse } from 'postcss';
import { describe, expect, it } from 'vitest';
import { auditSpacing } from '../design/phase19/tools/spacing-audit.mjs';

const files = readdirSync('src', { recursive: true, encoding: 'utf8' });
const styles = files.filter((file) => file.endsWith('.css')).map((file) => {
  const from = join('src', file);
  return { file, css: parse(readFileSync(from, 'utf8'), { from }) };
});
const tokens = styles.find(({ file }) => file === 'styles/tokens.css')!.css;
const components = styles.filter(({ file }) => !/^styles[\\/](tokens|motion)\.css$/.test(file));

const controlSizes = { xs: [24, 32], sm: [28, 44], md: [32, 44], lg: [40, 48] };
const stacking = { 'page-overlay': 10, 'desk-chrome': 20, panel: 30, float: 40, modal: 50, toast: 60, drag: 70 };

const controls = /(?:^|[\s>+~(:])(?:button|input|select|textarea|summary)(?![\w-])|\[role=["']?(?:button|tab|option|slider|switch|checkbox)["']?\]|\.(?:[\w-]*-button|button|wordmark|document-tab(?:-close|-trigger)?|palette-option|settings-close|settings-back|toolbar-tray-cell|toolbar-editor-(?:cell|item)|buffer-(?:option|filter|close)|search-field|page-field|outline-(?:row|link)|bookmark-ribbon|mobile-history-back|peek-(?:action|icon)|annotation-marker|study-(?:chip|filter|jump)|jump-origin-marker|reading-ruler-handle|welcome-composer-field)(?![\w-])/;
const bars = new Set(['.page-pill', '.top-bar', '.reader-chrome', '.document-tabs', '.mobile-bottom-bar', '.window-winbar']);

describe('Phase 19 size, spacing and stacking scales', () => {
  it('defines the fine and coarse control sizes and uses them on controls', () => {
    const coarse = tokens.nodes.find((node) => node.type === 'atrule' && node.name === 'media' && node.params === '(pointer: coarse)');
    const exact = (root: typeof tokens | typeof coarse, prop: string) => {
      const definitions: string[] = [];
      if (root?.type === 'root' || root?.type === 'atrule') {
        root.each((node) => {
          if (node.type === 'rule' && node.selector === ':root') node.walkDecls(prop, ({ value }) => { definitions.push(value); });
        });
      }
      return definitions;
    };
    for (const [size, [finePx, coarsePx]] of Object.entries(controlSizes)) {
      expect(exact(tokens, `--control-${size}`)).toEqual([`${finePx}px`]);
      expect(exact(coarse, `--control-${size}`)).toEqual([`${coarsePx}px`]);
    }

    const invalid: string[] = [];
    for (const { file, css } of components) {
      css.walkDecls(/^(?:min-)?(?:height|block-size)$/i, (declaration) => {
        const { parent, prop, value } = declaration;
        if (parent?.type !== 'rule') return;
        for (const selector of parent.selectors) {
          if (bars.has(selector) || !controls.test(selector)) continue;
          // Size declarations on icons and decorative descendants describe their artwork.
          if (/(?:[\s>](?:svg|\.annotation-color-dot|\.toolbar-item-grip)|::(?:before|after))$/.test(selector)) continue;
          if (/^(?:0|100%|auto|var\(--(?:control-(?:xs|sm|md|lg)|hit-min)\))$/.test(value)) continue;
          if (value === 'var(--icon-md)' && /input:is\(\[type="checkbox"\], \[type="radio"\]\)|input\[type="checkbox"\]/.test(selector)) continue;
          invalid.push(`${file}:${declaration.source?.start?.line} ${selector} { ${prop}: ${value} }`);
        }
      });
    }
    expect(invalid).toEqual([]);
  });

  it('keeps off-grid spacing at or below 40 values with an optical comment on each declaration', () => {
    const { count, findings } = auditSpacing();
    expect(count).toBeLessThanOrEqual(40);
    expect(findings.filter(({ optical }) => !optical)).toEqual([]);
  });

  it('gives coarse tabs room for a 44px target even in the compact reader', () => {
    const app = styles.find(({ file }) => file === 'styles/app.css')!.css;
    const compactTabs = '.app-shell[data-tabs="true"][data-compact-touch-ui="true"]';
    const rules: string[] = [];
    app.walkRules((rule) => {
      if (!rule.selectors.includes(compactTabs)) return;
      if (rule.parent?.type === 'atrule' && rule.parent.params === '(pointer: coarse)') {
        rule.walkDecls('--tab-bar-height', ({ value }) => { rules.push(value); });
      }
    });
    expect(rules).toEqual(['calc(var(--control-md) + var(--space-1))']);
  });

  it('uses only the stacking bands and small local indices', () => {
    const names = Object.keys(stacking).join('|');
    const band = `var\\(--z-(?:${names})\\)`;
    const allowed = new RegExp(`^(?:auto|-?[012]|${band}|calc\\(\\s*${band}\\s*\\+\\s*[1-5]\\s*\\))$`);
    for (const [layer, value] of Object.entries(stacking)) {
      const definitions: string[] = [];
      tokens.walkDecls(`--z-${layer}`, (declaration) => { definitions.push(declaration.value); });
      expect(definitions).toEqual([String(value)]);
    }
    const invalid: string[] = [];
    for (const { file, css } of styles.filter(({ file }) => file !== 'styles/tokens.css')) {
      css.walkDecls(/^z-index$/i, (declaration) => {
        if (!allowed.test(declaration.value)) invalid.push(`${file}:${declaration.source?.start?.line} ${declaration.value}`);
      });
    }
    expect(invalid).toEqual([]);
  });

  it('uses the shared scrollbar on every CSS scroller with vertical auto overflow', () => {
    const classLists = files.filter((file) => file.endsWith('.tsx')).flatMap((file) => {
      const source = readFileSync(join('src', file), 'utf8');
      return [...source.matchAll(/(?:className=|const className = [^\n]*?\?\s*)["']([\w -]+)["']/g)]
        .map(([, classes]) => classes.split(/\s+/));
    });
    const uncovered: string[] = [];
    for (const { file, css } of styles) {
      css.walkDecls(/^overflow(?:-y)?$/i, ({ parent, prop, value }) => {
        if (parent?.type !== 'rule') return;
        const axes = postcss.list.space(value);
        if ((prop === 'overflow-y' ? axes[0] : axes.at(-1)) !== 'auto') return;
        for (const selector of parent.selectors) {
          if (selector === '.document-tabs-list') continue;
          const target = selector.match(/\.([\w-]+)(?:\[[^\]]+\])*$/)?.[1];
          const occurrences = classLists.filter((classes) => target && classes.includes(target));
          if (!occurrences.length || !occurrences.every((classes) => classes.includes('scroll-area'))) {
            uncovered.push(`${file} ${selector}`);
          }
        }
      });
    }
    expect(uncovered).toEqual([]);
  });
});
