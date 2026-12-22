// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { IconButton } from '../src/components/layout/controls';
import { installTooltips, tooltipHost } from '../src/components/layout/tooltipHost';

let dispose: () => void;
let button: HTMLElement;
const tip = () => screen.queryByRole('tooltip');
const advance = async (ms: number) => {
  await vi.advanceTimersByTimeAsync(ms);
  await vi.dynamicImportSettled();
};
const hover = (target = button) => fireEvent.pointerOver(target, { pointerType: 'mouse' });

beforeEach(() => {
  vi.useFakeTimers();
  const { container } = render(<>
    <IconButton label="Open" shortcutHint="Ctrl / ⌘ + O"><span>O</span></IconButton>
    <button data-tip="Save" data-tip-detail="Open a document first" disabled aria-describedby="other" />
  </>);
  button = screen.getByRole('button', { name: 'Open' });
  dispose = installTooltips(container);
});
afterEach(() => {
  dispose();
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it('waits 500 ms, stays across children and swaps a single tooltip within the warm window', async () => {
  expect(button).toHaveAttribute('aria-keyshortcuts', 'Control+O');
  expect(button).not.toHaveAttribute('title');
  hover();
  await advance(499);
  expect(tip()).toBeNull();
  await advance(1);
  expect(tip()).toHaveTextContent('Open');
  expect([...tip()!.querySelectorAll('kbd')].map(k => k.textContent)).toEqual(['Ctrl', 'O']);
  expect(button).not.toHaveAttribute('aria-describedby');
  fireEvent.pointerOut(button, { relatedTarget: button.firstChild });
  await advance(80);
  expect(tip()).toBeVisible();
  fireEvent.pointerOut(button);
  await advance(79);
  expect(tip()).toBeVisible();
  await advance(1);
  expect(tip()).toBeNull();
  const save = screen.getByRole('button', { name: '' });
  hover(save);
  await advance(0);
  expect(tip()).toHaveAttribute('data-warm');
  expect(document.querySelectorAll('#tooltip-host')).toHaveLength(1);
  expect(save).toHaveAttribute('aria-describedby', 'other tooltip-detail');
  expect(document.getElementById('tooltip-detail')).toHaveTextContent('Open a document first');
  fireEvent.pointerDown(save);
  expect(save).toHaveAttribute('aria-describedby', 'other');
  expect(document.getElementById('tooltip-detail')).toBeInTheDocument();
  await advance(601);
  expect(tooltipHost.warm).toBe(false);
});

it('waits for visible keyboard focus only and consumes Escape only while shown', async () => {
  fireEvent.focusIn(button);
  await advance(500);
  expect(tip()).toBeNull();
  button.focus();
  await advance(299);
  expect(tip()).toBeNull();
  await advance(1);
  expect(tip()).toBeVisible();
  expect(fireEvent.keyDown(button, { key: 'Escape' })).toBe(false);
  expect(fireEvent.keyDown(button, { key: 'Escape' })).toBe(true);
  button.blur();
  button.focus();
  await advance(0);
  button.blur();
  expect(tip()).toBeNull();
});

it('ignores touch, coarse pointers, drags, expanded triggers and abandoned hovers', async () => {
  fireEvent.pointerOver(button, { pointerType: 'touch' });
  await advance(500);
  expect(tip()).toBeNull();
  fireEvent.pointerOver(button, { buttons: 1 });
  await advance(500);
  expect(tip()).toBeNull();
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  hover();
  await advance(500);
  expect(tip()).toBeNull();
  vi.unstubAllGlobals();
  button.setAttribute('aria-expanded', 'true');
  hover();
  await advance(500);
  expect(tip()).toBeNull();
  button.removeAttribute('aria-expanded');
  hover();
  await advance(499);
  fireEvent.pointerOut(button);
  await advance(500);
  expect(tip()).toBeNull();
});

it.each(['wheel', 'scroll', 'blur', 'dragstart', 'pointerdown', 'resize', 'disabled', 'aria-expanded', 'removed'])(
  'hides on %s', async reason => {
    hover();
    await advance(500);
    expect(tip()).toBeVisible();
    if (reason === 'removed') {
      const parent = button.parentElement!;
      button.remove();
      await advance(0);
      parent.prepend(button);
    }
    else if (reason === 'disabled' || reason === 'aria-expanded') button.setAttribute(reason, 'true');
    else (reason === 'blur' || reason === 'resize' ? window : button).dispatchEvent(new Event(reason));
    await advance(0);
    expect(tip()).toBeNull();
  });

it.each([
  ['left', 1, 200, 'right'], ['right', innerWidth - 10, 200, 'left'],
  ['top', 1, 2, 'bottom'], ['bottom', innerWidth - 10, innerHeight - 10, 'top'],
] as const)('flips %s and clamps the perpendicular axis', async (placement, x, y, side) => {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 150, 32));
  tooltipHost.show(new DOMRect(x, y, 8, 8), { label: 'Edge', placement }, { immediate: true });
  await advance(0);
  const node = tip()!;
  expect(node.dataset.side).toBe(side);
  expect(parseFloat(node.style.left)).toBeGreaterThanOrEqual(8);
  expect(parseFloat(node.style.top)).toBeGreaterThanOrEqual(8);
  expect(parseFloat(node.style.left) + 150).toBeLessThanOrEqual(innerWidth - 8);
  expect(parseFloat(node.style.top) + 32).toBeLessThanOrEqual(innerHeight - 8);
});

it('cancels pending work when the button changes state or the shell unmounts', async () => {
  hover();
  button.setAttribute('disabled', '');
  await advance(500);
  expect(tip()).toBeNull();
  button.removeAttribute('disabled');
  hover();
  dispose();
  await advance(500);
  expect(tip()).toBeNull();
});

it('uses the same lazy module for a sweep and respects platform-specific key names', async () => {
  vi.spyOn(navigator, 'platform', 'get').mockReturnValue('MacIntel');
  const { getByLabelText } = render(<IconButton label="Save as" shortcutHint="Ctrl / ⌘ + Shift + S" />,
    { container: button.parentElement! });
  const saveAs = getByLabelText('Save as');
  expect(saveAs).toHaveAttribute('aria-keyshortcuts', 'Meta+Shift+S');
  hover(saveAs);
  await advance(500);
  expect(tip()).toHaveTextContent('Save as⌘⇧S');
  const first = await import('../src/components/layout/TooltipView');
  tooltipHost.show(saveAs, { label: 'Second' });
  await advance(0);
  expect(tip()).toHaveTextContent('Second');
  expect(await import('../src/components/layout/TooltipView')).toBe(first);
});

it('draws above a modal, in the layer the toasts use, and clears with it', async () => {
  const dialog = document.createElement('dialog');
  dialog.setAttribute('open', '');
  dialog.innerHTML = '<button data-tip="Close settings" data-tip-detail="Why">x</button><div class="modal-toast-layer"></div>';
  button.parentElement!.append(dialog);
  const close = dialog.querySelector('button')!;
  hover(close);
  await advance(500);
  expect(tip()!.parentElement).toHaveClass('modal-toast-layer');
  expect(close).toHaveAccessibleDescription('Why');
  fireEvent.pointerDown(close);
  await advance(300);
  // Back on the page, the tip leaves the modal's layer again and there is still one description.
  hover();
  await advance(0);
  expect(tip()!.parentElement).toBe(button.parentElement);
  dialog.remove();
});
