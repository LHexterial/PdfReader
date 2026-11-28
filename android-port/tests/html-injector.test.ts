import { describe, expect, it } from 'vitest';
import { injectAndroidBridge } from '../scripts/html-injector.mjs';

const input = '<!doctype html><html><head><script type="module" src="./app.js"></script></head><body></body></html>';
const scriptMarker = 'data-lexipdf-android-bridge="script"';
const styleMarker = 'data-lexipdf-android-bridge="style"';

describe('injectAndroidBridge', () => {
  it('adds the synchronous bridge before the first module and the stylesheet inside the head', () => {
    const html = injectAndroidBridge(input);
    expect(html).toContain('<script src="./android-bridge.js" ' + scriptMarker + '></script>');
    expect(html.indexOf(scriptMarker)).toBeLessThan(html.indexOf('<script type="module"'));
    expect(html).toContain('<link rel="stylesheet" href="./android-shell.css" ' + styleMarker + ' />');
    expect(html.indexOf(styleMarker)).toBeLessThan(html.indexOf('</head>'));
  });

  it('is idempotent and fills in a missing tag on partially injected HTML', () => {
    const html = injectAndroidBridge(input);
    expect(injectAndroidBridge(html)).toBe(html);
    const onlyStyle = html.replace(/<script src="\.\/android-bridge\.js"[^>]*><\/script>/, '');
    const repaired = injectAndroidBridge(onlyStyle);
    expect(repaired.match(new RegExp(scriptMarker, 'g'))).toHaveLength(1);
    expect(repaired.match(new RegExp(styleMarker, 'g'))).toHaveLength(1);
  });

  it('ignores commented and inline tag-like text and handles reordered attributes', () => {
    const html = injectAndroidBridge(`<HEAD>
      <!-- <script type="module" ${scriptMarker}></script><link ${styleMarker}></link> -->
      <script>const example = '<script type="module">';</script>
    </HEAD><body><SCRIPT SRC="./main.js" TYPE='module'></SCRIPT></body>`);
    const bridge = html.indexOf('<script src="./android-bridge.js"');
    expect(bridge).toBeGreaterThan(html.indexOf('</HEAD>'));
    expect(bridge).toBeLessThan(html.indexOf('<SCRIPT SRC='));
  });

  it('reports a missing or implicitly closed head and a missing module entry', () => {
    expect(() => injectAndroidBridge('<body><script type="module"></script></body>')).toThrow(/<head>/);
    expect(() => injectAndroidBridge('<head><body><script type="module"></script></body>')).toThrow(/<\/head>/);
    expect(() => injectAndroidBridge('<head></head><script src="classic.js"></script>')).toThrow(/type="module"/);
  });
});
