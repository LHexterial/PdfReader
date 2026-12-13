// @vitest-environment jsdom

import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { setSessionSeal } from '../src/components/reading/sessionSeal';
import { EndColophon } from '../src/components/viewer/EndColophon';
import { firstFinishPage } from '../src/store/useReadingSessionStore';
import { setMotionPreference } from '../src/utils/motion';

afterEach(() => {
  cleanup();
  setSessionSeal(undefined);
  setMotionPreference('system');
});

function mountEnding(pages: number, finishedBefore = false, documentId = 'doc') {
  const root = { current: document.createElement('main') };
  root.current.getBoundingClientRect = () => new DOMRect(0, 0, 800, 600);
  const props = { root, pages, finishedBefore, documentId };
  const { container, rerender } = render(<EndColophon {...props} near={false} />);
  const colophon = container.querySelector<HTMLElement>('.end-colophon')!;
  colophon.getBoundingClientRect = () => new DOMRect(0, 480, 800, 120);
  expect(colophon.querySelector('.end-colophon-mark')).toBeEmptyDOMElement();
  expect(colophon.querySelector('.end-colophon-seal')).toBeNull();
  rerender(<EndColophon {...props} near />);
  return colophon;
}

it.each([
  [1, 'leaves-unfurl'],
  [3, 'leaves-unfurl'],
  [4, 'leaves-unfurl'],
  [49, 'leaves-unfurl'],
  [50, 'vine-grow'],
  [80, 'vine-grow'],
] as const)('uses the correct mark and seal for %i pages', (pages, name) => {
  const ending = mountEnding(pages);
  const mark = ending.querySelector('.end-colophon-mark .ornament')!;
  expect(mark).toHaveAttribute('data-ornament', name);
  const svg = mark.querySelector('svg')!;
  fireEvent.animationEnd(svg.querySelector('.m-drop, .m-pop')!);
  expect(ending.querySelector('.end-colophon-seal')).toBeNull();
  expect(ending).not.toHaveTextContent('Finished');
  fireEvent.animationEnd(svg.lastElementChild!);
  const seal = ending.querySelector('.end-colophon-seal');
  if (pages <= 3) {
    expect(seal).toBeNull();
    expect(ending).not.toHaveTextContent('Finished');
  } else {
    expect(seal).toHaveAttribute('data-ornament', 'seal-press');
    expect(seal).not.toHaveAttribute('data-still');
    expect(ending.querySelector('.visually-hidden')).toHaveTextContent('· Finished');
  }
});

it('shows a previously finished seal still as soon as the colophon is seen', () => {
  const ending = mountEnding(12, true);
  expect(ending.querySelector('.end-colophon-seal')).toHaveAttribute('data-still', 'true');
  expect(ending.querySelector('.end-colophon-mark .ornament')).not.toHaveAttribute('data-still');
  expect(mountEnding(3, true)).not.toHaveTextContent('Finished');
});

it('mounts the finished seal immediately when motion is reduced', () => {
  setMotionPreference('reduced');
  const ending = mountEnding(80);
  expect(ending.querySelector('.end-colophon-seal')).toHaveAttribute('data-still', 'true');
  expect(ending).toHaveTextContent('Finished');
});

it('shows the seal if reduced motion cancels an in-progress drawing', () => {
  const ending = mountEnding(12);
  expect(ending.querySelector('.end-colophon-seal')).toBeNull();
  act(() => setMotionPreference('reduced'));
  expect(ending.querySelector('.end-colophon-seal')).toHaveAttribute('data-still', 'true');
});

it.each([12, 80])('keeps the %i-page ending still after restoring full motion', (pages) => {
  if (pages === 80) setMotionPreference('reduced');
  const ending = mountEnding(pages);
  if (pages === 12) act(() => setMotionPreference('reduced'));
  const seal = ending.querySelector('.end-colophon-seal');
  expect(seal).toHaveAttribute('data-still', 'true');

  act(() => setMotionPreference('full'));
  expect(ending.querySelector('.end-colophon-seal')).toBe(seal);
  expect(seal).toHaveAttribute('data-still', 'true');
  expect(ending.querySelector('.end-colophon-mark .ornament')).toHaveAttribute('data-still', 'true');
  expect(ending).toHaveTextContent('Finished');
});

it('hides its seal while the session card shows this document\'s seal, and keeps the finished text', () => {
  const ending = mountEnding(12, true);
  const seal = ending.querySelector('.end-colophon-seal')!;
  expect(seal).not.toHaveAttribute('data-yield');
  act(() => setSessionSeal('another-doc'));
  expect(seal).not.toHaveAttribute('data-yield');
  act(() => setSessionSeal('doc'));
  expect(seal).toHaveAttribute('data-yield', 'true');
  expect(ending.querySelector('.visually-hidden')).toHaveTextContent('· Finished');
  act(() => setSessionSeal(undefined));
  expect(seal).not.toHaveAttribute('data-yield');
});

it('counts a first finish only for documents long enough to carry the ending seal', () => {
  expect(firstFinishPage({ lastPage: 1, numPages: 3 })).toBeUndefined();
  expect(firstFinishPage({ lastPage: 1, numPages: 4 })).toBe(4);
  expect(firstFinishPage({ lastPage: 12, numPages: 12 })).toBeUndefined();
  expect(firstFinishPage(undefined)).toBeUndefined();
});
