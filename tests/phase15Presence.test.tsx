// @vitest-environment jsdom

import { act, cleanup, render, screen } from '@testing-library/react';
import { useRef, useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setMotionPreference } from '../src/utils/motion';
import {
  PRESENCE_TIMEOUT_MS, Presence, PresenceList, openOverlay, useModalDialog, usePresenceClosing,
} from '../src/utils/presence';

type FakeAnimation = { finished: Promise<void>; finish: () => void; playState: string; effect: unknown };

let pending: FakeAnimation[] = [];

function fakeAnimation(endTime = 112): FakeAnimation {
  let resolve!: () => void;
  const finished = new Promise<void>((done) => { resolve = done; });
  const animation: FakeAnimation = {
    finished, playState: 'running', effect: { getComputedTiming: () => ({ endTime }) },
    finish: () => { animation.playState = 'finished'; resolve(); },
  };
  return animation;
}

/** Pretends the browser runs a CSS exit animation on every closing wrapper. */
function installAnimations(endTime = 112) {
  Object.defineProperty(Element.prototype, 'getAnimations', {
    configurable: true,
    value(this: Element) {
      if (this.getAttribute('data-presence') !== 'closing') return [];
      const animation = fakeAnimation(endTime);
      pending.push(animation);
      return [animation];
    },
  });
}

async function finishAll() {
  await act(async () => {
    for (const animation of pending.splice(0)) animation.finish();
    await Promise.resolve();
  });
}

function Toggle({ initial = true, children }: { initial?: boolean; children: (show: boolean) => React.ReactNode }) {
  const [show, setShow] = useState(initial);
  return <>
    <button type="button" onClick={() => setShow((value) => !value)}>toggle</button>
    {children(show)}
  </>;
}

beforeEach(() => {
  pending = [];
  setMotionPreference('full');
});

afterEach(() => {
  cleanup();
  delete (Element.prototype as { getAnimations?: unknown }).getAnimations;
  setMotionPreference('system');
  vi.useRealTimers();
});

describe('Phase 15 presence', () => {
  it('unmounts at once where the browser cannot report animations', () => {
    render(<Toggle>{(show) => <Presence show={show}><p>card</p></Presence>}</Toggle>);
    expect(screen.getByText('card')).toBeInTheDocument();
    act(() => screen.getByRole('button').click());
    expect(screen.queryByText('card')).not.toBeInTheDocument();
  });

  it('keeps the last content, inert and marked closing, until the exit animation ends', async () => {
    installAnimations();
    render(<Toggle>{(show) => <Presence show={show}>{show && <p>card</p>}</Presence>}</Toggle>);
    act(() => screen.getByRole('button').click());
    const card = screen.getByText('card');
    const frame = card.parentElement!;
    expect(frame).toHaveAttribute('data-presence', 'closing');
    expect(frame).toHaveAttribute('inert');
    expect(pending).toHaveLength(1);
    await finishAll();
    expect(screen.queryByText('card')).not.toBeInTheDocument();
  });

  it('comes straight back when reopened during its exit', async () => {
    installAnimations();
    render(<Toggle>{(show) => <Presence show={show}><p>card</p></Presence>}</Toggle>);
    act(() => screen.getByRole('button').click());
    act(() => screen.getByRole('button').click());
    expect(screen.getByText('card').parentElement).toHaveAttribute('data-presence', 'open');
    expect(screen.getByText('card').parentElement).not.toHaveAttribute('inert');
    await finishAll();
    expect(screen.getByText('card')).toBeInTheDocument();
  });

  it('falls back to a timeout when an exit animation never reports its end', () => {
    vi.useFakeTimers();
    installAnimations();
    render(<Toggle>{(show) => <Presence show={show}><p>card</p></Presence>}</Toggle>);
    act(() => screen.getByRole('button').click());
    expect(screen.getByText('card')).toBeInTheDocument();
    act(() => { vi.advanceTimersByTime(PRESENCE_TIMEOUT_MS); });
    expect(screen.queryByText('card')).not.toBeInTheDocument();
  });

  it('ignores infinite animations such as spinners', async () => {
    installAnimations(Infinity);
    render(<Toggle>{(show) => <Presence show={show}><p>card</p></Presence>}</Toggle>);
    act(() => screen.getByRole('button').click());
    await act(async () => { await Promise.resolve(); });
    expect(screen.queryByText('card')).not.toBeInTheDocument();
  });

  it('skips the exit animation with reduced motion', () => {
    installAnimations();
    setMotionPreference('reduced');
    render(<Toggle>{(show) => <Presence show={show}><p>card</p></Presence>}</Toggle>);
    act(() => screen.getByRole('button').click());
    expect(screen.queryByText('card')).not.toBeInTheDocument();
    expect(pending).toHaveLength(0);
  });

  it('tells content it is closing', () => {
    installAnimations();
    function Probe() {
      return <p>{usePresenceClosing() ? 'leaving' : 'here'}</p>;
    }
    render(<Toggle>{(show) => <Presence show={show}><Probe /></Presence>}</Toggle>);
    expect(screen.getByText('here')).toBeInTheDocument();
    act(() => screen.getByRole('button').click());
    expect(screen.getByText('leaving')).toBeInTheDocument();
  });

  it('lets removed list items play their exit in place, in order', async () => {
    installAnimations();
    const view = render(<PresenceList items={['a', 'b', 'c']} getKey={(item) => item}>{(item) => <p>{item}</p>}</PresenceList>);
    view.rerender(<PresenceList items={['a', 'c']} getKey={(item) => item}>{(item) => <p>{item}</p>}</PresenceList>);
    expect([...view.container.querySelectorAll('p')].map((node) => node.textContent)).toEqual(['a', 'b', 'c']);
    expect(screen.getByText('b').parentElement).toHaveAttribute('data-presence', 'closing');
    await finishAll();
    expect([...view.container.querySelectorAll('p')].map((node) => node.textContent)).toEqual(['a', 'c']);
  });

  it('does not count a closing overlay as open', async () => {
    installAnimations();
    render(<Toggle>{(show) => <Presence show={show}><div className="peek-card">card</div></Presence>}</Toggle>);
    expect(openOverlay('.peek-card')).toBe(screen.getByText('card'));
    act(() => screen.getByRole('button').click());
    expect(document.querySelector('.peek-card')).not.toBeNull();
    expect(openOverlay('.peek-card')).toBeNull();
    await finishAll();
  });

  it('closes a modal dialog when its exit starts, before it unmounts', async () => {
    installAnimations();
    const close = vi.fn(function (this: HTMLDialogElement) { this.open = false; });
    Object.defineProperties(HTMLDialogElement.prototype, {
      showModal: { configurable: true, value(this: HTMLDialogElement) { this.open = true; } },
      close: { configurable: true, value: close },
    });
    function Modal() {
      const dialog = useRef<HTMLDialogElement>(null);
      useModalDialog(dialog);
      return <dialog ref={dialog} aria-label="settings" />;
    }
    render(<Toggle>{(show) => <Presence show={show}><Modal /></Presence>}</Toggle>);
    const dialog = document.querySelector('dialog')!;
    expect(dialog.open).toBe(true);
    act(() => screen.getByRole('button', { name: 'toggle', hidden: true }).click());
    expect(document.querySelector('dialog')).toBe(dialog);
    expect(dialog.open).toBe(false);
    expect(close).toHaveBeenCalledTimes(1);
    await finishAll();
    expect(document.querySelector('dialog')).toBeNull();
    expect(close).toHaveBeenCalledTimes(1);
  });
});
