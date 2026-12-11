// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import FirstSteps from '../src/components/layout/FirstSteps';
import { platformShortcut } from '../src/utils/platformKeys';

afterEach(cleanup);

describe('Phase 21 First steps art', () => {
  it('shows the three still onboarding scenes at a fixed stroke weight', async () => {
    render(<FirstSteps openPicker={vi.fn()} play />);
    const firstSteps = within(screen.getByRole('region', { name: 'First steps' }));
    const art = document.querySelector('.first-steps-art');
    expect(art).toHaveAttribute('aria-hidden', 'true');

    for (const [step, name] of ['onboard-read', 'onboard-learn', 'onboard-annotate'].entries()) {
      fireEvent.click(firstSteps.getByRole('button', { name: new RegExp(`^Step ${step + 1}:`) }));
      await waitFor(() => {
        const scene = document.querySelector(`.first-steps-art [data-ornament="${name}"]`);
        expect(scene).toHaveAttribute('data-fixed-stroke');
        expect(scene).toHaveAttribute('data-still', 'true');
        expect(scene?.querySelector('svg')).toHaveAttribute('viewBox', '0 0 320 200');
      });
    }
  });

  it('keeps the fourth step as the palette shortcut keycaps', async () => {
    render(<FirstSteps openPicker={vi.fn()} play />);
    fireEvent.click(screen.getByRole('button', { name: 'Step 4: The rest is one key away' }));

    const keys = platformShortcut('Ctrl / ⌘ + K').split(/\s*\+\s*/);
    await waitFor(() => {
      const keycaps = document.querySelectorAll('.first-steps-art kbd');
      expect(Array.from(keycaps, (keycap) => keycap.textContent)).toEqual(keys);
    });
    expect(document.querySelector('.first-steps-art [data-ornament]')).toBeNull();
  });
});
