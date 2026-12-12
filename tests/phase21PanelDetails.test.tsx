// @vitest-environment jsdom

import 'fake-indexeddb/auto';
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { StudyThread } from '../src/components/translation/StudyThread';
import { TranslationProvider, useTranslationActions } from '../src/store/useTranslationStore';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('Phase 21 panel details', () => {
  it('separates only subsequent user turns with a decorative dinkus', async () => {
    let store!: ReturnType<typeof useTranslationActions>;
    function Thread() {
      store = useTranslationActions();
      return <StudyThread />;
    }
    const { container } = render(<TranslationProvider><Thread /></TranslationProvider>);
    await act(async () => {
      store.lookup('abstract');
      await store.askFollowUp('Meaning?');
    });
    expect(container.querySelectorAll('li[data-role=user]')).toHaveLength(1);
    expect(container.querySelector('.study-dinkus')).toBeNull();
    await act(async () => {
      await store.askFollowUp('Context?');
      await store.askFollowUp('Other uses?');
    });
    expect(container.querySelectorAll('li.study-dinkus[aria-hidden=true] > [data-ornament=dinkus]')).toHaveLength(2);
    expect(container.querySelectorAll('.study-dinkus + [data-role=user]')).toHaveLength(2);
  });
});
