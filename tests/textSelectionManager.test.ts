// @vitest-environment jsdom

import { fireEvent } from '@testing-library/dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { registerTextLayer } from '../src/components/viewer/textSelectionManager';

const unregister: Array<() => void> = [];

function textLayer() {
  const reader = document.createElement('main');
  reader.className = 'reader-scroll';
  reader.innerHTML = `<div class="textLayer" style="width: 600px; height: 800px">
    <span class="markedContent"><span>First</span><span>Second</span><span>Third</span></span>
    <div class="end-of-content"></div>
  </div>`;
  document.body.append(reader);
  const layer = reader.querySelector<HTMLElement>('.textLayer')!;
  const end = layer.querySelector<HTMLElement>('.end-of-content')!;
  const [first, second] = layer.querySelectorAll('.markedContent > span');
  unregister.push(registerTextLayer(layer, end));
  return { reader, layer, end, first, second };
}

afterEach(() => {
  while (unregister.length) unregister.pop()!();
  document.getSelection()?.removeAllRanges();
  document.body.replaceChildren();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('PDF text selection stabilization', () => {
  it('keeps the selecting class across pointerleave and resets on pointerup and blur', () => {
    const { reader, layer, first } = textLayer();
    reader.dataset.pan = 'grab';
    fireEvent.mouseDown(first, { button: 0 });
    expect(layer).not.toHaveClass('selecting');
    delete reader.dataset.pan;

    fireEvent.pointerDown(first, { button: 0 });
    fireEvent.mouseDown(first, { button: 0 });
    fireEvent.pointerLeave(layer);
    expect(layer).toHaveClass('selecting');
    fireEvent.pointerUp(document.body);
    expect(layer).not.toHaveClass('selecting');

    fireEvent.pointerDown(first, { button: 0 });
    fireEvent.mouseDown(first, { button: 0 });
    expect(layer).toHaveClass('selecting');
    fireEvent.blur(window);
    expect(layer).not.toHaveClass('selecting');
  });

  it('moves the end marker next to either moving selection boundary and resets it', () => {
    const { layer, end, first, second } = textLayer();
    const range = document.createRange();
    range.setStart(first.firstChild!, 1);
    range.setEnd(second.firstChild!, 2);
    const selection = document.getSelection()!;
    selection.addRange(range);
    fireEvent(document, new Event('selectionchange'));
    expect(layer).toHaveClass('selecting');
    expect(second.nextSibling).toBe(end);
    expect([end.style.width, end.style.height, end.style.userSelect]).toEqual(['600px', '800px', 'text']);

    range.setStart(first.firstChild!, 2);
    fireEvent(document, new Event('selectionchange'));
    expect(first.previousSibling).toBe(end);
    expect(selection.toString()).toBe('rstSe');
    fireEvent.pointerUp(document.body);
    expect(layer.lastElementChild).toBe(end);
    expect(layer).not.toHaveClass('selecting');
    expect([end.style.width, end.style.height, end.style.userSelect]).toEqual(['', '', '']);

    range.setStart(first.firstChild!, 0);
    range.setEnd(second.firstChild!, 0);
    fireEvent(document, new Event('selectionchange'));
    expect(first.nextSibling).toBe(end);
    selection.removeAllRanges();
    fireEvent(document, new Event('selectionchange'));
    expect(layer.lastElementChild).toBe(end);
    expect(layer).not.toHaveClass('selecting');
  });

  it('auto-scrolls only the reader where the drag started and stops on release', () => {
    vi.useFakeTimers();
    const { reader, first } = textLayer();
    const other = textLayer();
    vi.spyOn(reader, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 100, 600, 400));
    reader.scrollTop = 200;
    fireEvent.pointerDown(first, { button: 0, pointerType: 'mouse' });
    fireEvent.pointerMove(other.first, { pointerType: 'mouse', clientY: 482 });
    vi.advanceTimersToNextFrame();
    expect(reader.scrollTop).toBe(211);
    expect(other.reader.scrollTop).toBe(0);
    vi.advanceTimersToNextFrame();
    expect(reader.scrollTop).toBe(222);

    fireEvent.pointerMove(first, { pointerType: 'mouse', clientY: 100 });
    vi.advanceTimersToNextFrame();
    expect(reader.scrollTop).toBe(204);
    fireEvent.pointerUp(document.body);
    vi.advanceTimersToNextFrame();
    expect(reader.scrollTop).toBe(204);
  });
});
