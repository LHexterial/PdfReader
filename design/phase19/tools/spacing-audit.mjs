#!/usr/bin/env node
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import postcss from 'postcss';

const sourceRoot = fileURLToPath(new URL('../../../src/', import.meta.url));
const spacingProperty = /^(?:(?:padding|margin|inset)(?:-[\w-]+)?|gap|row-gap|column-gap)$/i;
const opticalComment = /\/\*\s*optical\s*\*\//;

function withoutVariables(value) {
  let start = 0;
  let depth = 0;
  let stripped = '';
  for (const token of value.matchAll(/\bvar\(|[()]/gi)) {
    if (depth === 0) {
      if (token[0].length === 1) continue;
      stripped += `${value.slice(start, token.index)} `;
      depth = 1;
    } else if (token[0] !== ')') {
      depth += 1;
    } else if (--depth === 0) {
      start = token.index + 1;
    }
  }
  return stripped + value.slice(start);
}

export function auditSpacing(root = sourceRoot) {
  const findings = [];
  const files = readdirSync(root, { recursive: true, encoding: 'utf8' }).sort();
  for (const file of files) {
    if (!file.endsWith('.css') || /^styles[\\/](?:tokens|motion)\.css$/.test(file)) continue;
    const css = readFileSync(join(root, file), 'utf8');
    postcss.parse(css, { from: file }).walkDecls(spacingProperty, (declaration) => {
      const { start, end } = declaration.source;
      const raw = css.slice(start.offset, end.offset);
      const value = withoutVariables(declaration.value.replace(/\/\*[\s\S]*?\*\//g, ' '));
      const pixels = [...value.matchAll(/(?<![\w.-])-?(?:\d*\.\d+|\d+)px\b/gi)]
        .map(([literal]) => literal)
        .filter((literal) => parseFloat(literal) % 4 !== 0);
      if (!pixels.length) return;

      const trailing = css.slice(end.offset).match(/^[\t ]*;?[\t ]*(\/\*[^\r\n]*?\*\/)/)?.[1];
      findings.push({
        file,
        line: start.line,
        selector: declaration.parent.selector,
        property: declaration.prop,
        pixels,
        optical: opticalComment.test(raw) || opticalComment.test(trailing ?? ''),
      });
    });
  }
  return { count: findings.reduce((total, { pixels }) => total + pixels.length, 0), findings };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { count, findings } = auditSpacing();
  for (const { file, line, selector, property, pixels, optical } of findings) {
    console.log(`${file}:${line} ${selector} ${property}: ${pixels.join(', ')}${optical ? ' (optical)' : ''}`);
  }
  console.log(`${count} off-grid pixel values (${findings.filter(({ optical }) => !optical).length} unmarked declarations)`);
}
