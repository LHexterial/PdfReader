// @vitest-environment jsdom

import { cleanup, render } from '@testing-library/react';
import { useRef } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { afterEach, describe, expect, it } from 'vitest';
import { useCleanCopy } from '../src/components/viewer/useCleanCopy';
import { collectCopyLines, textLayerPageHeight } from '../src/utils/copyLines';

const doc = {} as PDFDocumentProxy;

/** A PDF.js-like text layer: positioned spans, <br> at line ends, page height 1000 units. */
function page(number: number, lines: [string, number][]) {
  const spans = lines.map(([text, top]) =>
    `<span role="presentation" style="left: 10%; top: ${top}%; --font-height: 10px">${text}</span><br role="presentation">`).join('');
  return `<div class="pdf-page" data-page-number="${number}"><span class="page-badge">Page ${number}</span>`
    + `<div class="textLayer" style="height: 1000px; --scale-factor: 1">${spans}</div></div>`;
}

function Reader({ enabled = true }: { enabled?: boolean }) {
  const root = useRef<HTMLDivElement>(null);
  useCleanCopy({ root, doc, docInstance: 1, enabled });
  return <div>
    <div ref={root} className="reader" dangerouslySetInnerHTML={{ __html:
      page(1, [['Neural networks learn an algo-', 50], ['rithm from data.', 51.6], ['12', 96]])
      + page(2, [['13', 3], ['It generalises', 10], ['well.', 11.6]]) }} />
    <aside><input defaultValue="sidebar text" /><p className="sidebar-note">A note in the sidebar</p></aside>
  </div>;
}

function select(start: Node, startOffset: number, end: Node, endOffset: number) {
  const range = document.createRange();
  range.setStart(start, startOffset);
  range.setEnd(end, endOffset);
  const selection = window.getSelection()!;
  selection.removeAllRanges();
  selection.addRange(range);
  return range;
}

function copy() {
  const data = new Map<string, string>();
  const event = new Event('copy', { bubbles: true, cancelable: true }) as ClipboardEvent;
  Object.defineProperty(event, 'clipboardData', { value: { setData: (type: string, value: string) => data.set(type, value) } });
  document.body.dispatchEvent(event);
  return { data, prevented: event.defaultPrevented };
}

const textOf = (selector: string, index = 0) => document.querySelectorAll(selector)[index].firstChild!;

afterEach(() => {
  window.getSelection()?.removeAllRanges();
  cleanup();
});

describe('Phase 15 copy event', () => {
  it('reads the page height PDF.js writes into the layer size', () => {
    const layer = document.createElement('div');
    Object.defineProperty(layer, 'style', { value: { height: 'round(down, var(--total-scale-factor) * 792px, var(--scale-round-y))' } });
    expect(textLayerPageHeight(layer)).toBe(792);
  });

  it('puts clean text on the clipboard for a selection across pages', () => {
    render(<Reader />);
    const spans = '.textLayer span';
    select(textOf(spans, 0), 7, textOf(spans, 5), 5);
    const { data, prevented } = copy();
    expect(prevented).toBe(true);
    expect(data.get('text/plain')).toBe('networks learn an algorithm from data.\n\nIt generalises well.');
    expect(data.get('text/html')).toBe('<p>networks learn an algorithm from data.</p><p>It generalises well.</p>');
  });

  it('skips page badges between pages when collecting lines', () => {
    render(<Reader />);
    const range = select(textOf('.textLayer span', 1), 0, textOf('.textLayer span', 4), 7);
    const lines = collectCopyLines(range)!;
    expect(lines.map(({ text, page }) => [text, page])).toEqual([
      ['rithm from data.', 1], ['12', 1], ['13', 2], ['It gene', 2],
    ]);
    expect(lines[0].top).toBeCloseTo(0.516);
    expect(lines[0].height).toBeCloseTo(0.01);
  });

  it('leaves copies outside the text layers alone', () => {
    render(<Reader />);
    select(textOf('.sidebar-note'), 0, textOf('.sidebar-note'), 6);
    expect(copy().prevented).toBe(false);
    // A selection that starts in the PDF but ends in the sidebar is not a PDF selection either.
    select(textOf('.textLayer span'), 0, textOf('.sidebar-note'), 6);
    expect(copy().prevented).toBe(false);
  });

  it('does nothing when clean copy is off', () => {
    render(<Reader enabled={false} />);
    select(textOf('.textLayer span', 0), 0, textOf('.textLayer span', 1), 5);
    expect(copy().prevented).toBe(false);
  });
});
