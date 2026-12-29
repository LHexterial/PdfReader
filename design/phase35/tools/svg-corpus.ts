// Shared by Vitest and the offline Chromium check. All addresses use the reserved .invalid domain.
export const svg = (body: string, attrs = '') => `<svg viewBox="0 0 100 100" ${attrs}>${body}</svg>`;
const remote = 'https://svg-test.invalid/fixture';
const flag = 'window.__svgRan = true';
export const refused = [
  ...['script', 'style', 'foreignObject', 'image', 'use', 'a', 'animate', 'set', 'filter', 'iframe',
    'font', 'symbol', 'pattern', 'mask', 'metadata', 'unknown', 'svg'].map(tag => svg(`<g><circle r="4"/><${tag}/></g>`)),
  svg(`<script>${flag}</script>`),
  svg(`<image href="${remote}"/>`),
  svg(`<a href="javascript:${flag}"><text>test</text></a>`),
  svg(`<style>@import "${remote}"; @font-face{font-family:test;src:url(${remote})}</style>`),
  svg(`<foreignObject><img xmlns="http://www.w3.org/1999/xhtml" src="${remote}"/></foreignObject>`),
  `<!DOCTYPE svg [<!ENTITY word "value"><!ENTITY pair "&word;&word;">]>` + svg('<text>&pair;</text>'),
  `<!DOCTYPE svg SYSTEM "${remote}">` + svg(''),
  `<?xml-stylesheet href="${remote}"?>` + svg(''),
  svg('<g xmlns="urn:other"><path/></g>'),
  svg('<s:path xmlns:s="http://www.w3.org/2000/svg"/>'),
  svg('<g xmlns=""><text>different namespace</text></g>', 'xmlns="http://www.w3.org/2000/svg"'),
  svg('<text><g/></text>'), svg('<g></svg>'), '<svg/>', '<g viewBox="0 0 1 1"/>',
  ...['0 0 0 10', '0 0 10 -1', '0 0 10', '0 0 1e999 4', '0 0 NaN 3'].map(v => `<svg viewBox="${v}"/>`),
  svg('<path><marker id="head"/></path>'), svg('<marker id="outer"><marker id="inner"/></marker>'),
  svg('<marker id="head"/><marker id="head"/>'),
  svg('<g>'.repeat(8) + '</g>'.repeat(8)), svg('<g/>'.repeat(400)), svg('<g/>'.repeat(10_000)),
  svg('<text>' + 'a'.repeat(40_000) + '</text>'),
];

export const stripped = [
  svg(`<rect width="4" onclick="${flag}" onmouseover="${flag}" class="outside" style="fill:url(${remote})"/>`, `onload="${flag}"`),
  svg(`<path d="M0 0" href="javascript:${flag}" xlink:href="${remote}" xml:base="${remote}"/>`, 'xmlns:xlink="http://www.w3.org/1999/xlink"'),
  svg(`<line marker-end="url(${remote})" stroke="url(#paint)" fill="url(${remote})" filter="url(${remote})"/>`),
  svg(`<text font-family="test" font-size="1e999" id="outside" tabIndex="0">label</text>`),
  svg('<circle cx="1e999" r="-1" opacity="Infinity" stroke-width="9999999999"/>'),
  svg('<path d="M0 0 L1e999 2" transform="scale(1e999)" stroke-dasharray="1, -2"/>'),
  svg('<path marker-end="url(#missing)" transform="url(#bad)" stroke-width="1;fill:red"/>'),
  svg('<defs><marker id="m"><path marker-end="url(#m)"/></marker></defs>'),
  svg('<defs><marker id="outside bad"/></defs><path d="M0 1L" transform="rotate(20, 4)"/>'),
  svg('<path d="M0 0 A1 2 0 4 0 3 4" marker-end="url(#head)"/><circle id="head"/>'),
  svg('<polygon points="0 0 NaN 3" ref="x" key="x" dangerouslySetInnerHTML="test"/>'),
];

export const boundary = svg('<line x1="10" y1="20" x2="90" y2="80" stroke="ink" stroke-width="2" opacity=".5"/>'.repeat(399)).padEnd(40_000);
